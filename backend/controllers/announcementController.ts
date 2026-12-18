import { Request, Response } from 'express';
import Announcement from '../models/announcementModel';

const meetingLinkMarker = /\n*\[\[AJANGBILE_ZOOM_JOIN_URL:([A-Za-z0-9_-]+)\]\]\s*$/;

const normalizeZoomJoinUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2048) return null;

  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const isZoomHost = host === 'zoom.us' || host.endsWith('.zoom.us');

    if (
      url.protocol !== 'https:' ||
      !isZoomHost ||
      url.username ||
      url.password
    ) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
};

const splitMeetingLink = (message: unknown) => {
  const rawMessage = typeof message === 'string' ? message : '';
  const match = rawMessage.match(meetingLinkMarker);

  if (!match) {
    return { message: rawMessage, meetingJoinUrl: '' };
  }

  let meetingJoinUrl = '';

  try {
    const decoded = Buffer.from(match[1], 'base64url').toString('utf8');
    meetingJoinUrl = normalizeZoomJoinUrl(decoded) || '';
  } catch {
    meetingJoinUrl = '';
  }

  return {
    message: rawMessage.slice(0, match.index).trimEnd(),
    meetingJoinUrl,
  };
};

const combineMeetingLink = (message: unknown, meetingJoinUrl: string) => {
  const cleanMessage = splitMeetingLink(message).message.trimEnd();

  if (!meetingJoinUrl) return cleanMessage;

  const marker = Buffer.from(meetingJoinUrl, 'utf8').toString('base64url');
  return `${cleanMessage}${cleanMessage ? '\n\n' : ''}[[AJANGBILE_ZOOM_JOIN_URL:${marker}]]`;
};

// ================================
// CREATE
// ================================

export const createAnnouncement = async (req: Request, res: Response) => {
  try {
    const category = req.body.category;
    const meetingJoinUrl = normalizeZoomJoinUrl(req.body.meetingJoinUrl ?? '');

    if (meetingJoinUrl === null) {
      res.status(400).json({
        success: false,
        message: 'Enter a valid HTTPS Zoom meeting link.',
      });
      return;
    }

    if (meetingJoinUrl && category !== 'Event') {
      res.status(400).json({
        success: false,
        message: 'Zoom meeting links can only be added to events.',
      });
      return;
    }

    // Only one announcement can be pinned
    if (req.body.pinned === true || req.body.pinned === 'true') {
      await Announcement.updateMany({}, { pinned: false });
    }

    const announcement = await Announcement.create({
      title: req.body.title,
      message: combineMeetingLink(
        req.body.message,
        category === 'Event' ? meetingJoinUrl : '',
      ),
      category,
      pinned: req.body.pinned === true || req.body.pinned === 'true',
      image: req.body.images?.[0] || '',
    });

    const record = announcement.toObject();
    const eventContent = splitMeetingLink(record.message);

    res.status(201).json({
      success: true,
      announcement: {
        ...record,
        message: eventContent.message,
        meetingJoinUrl: eventContent.meetingJoinUrl,
      },
    });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to create announcement.',
    });
  }
};

// ================================
// GET ALL
// ================================

export const getAnnouncements = async (_req: Request, res: Response) => {
  try {
    const records = await Announcement.find({ active: { $ne: false } }).sort({
      pinned: -1,
      createdAt: -1,
    });
    const announcements = records.map((record) => {
      const data = record.toObject();
      return { ...data, message: splitMeetingLink(data.message).message };
    });

    res.set('Cache-Control', 'no-store');
    res.status(200).json({
      success: true,
      announcements,
    });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to load announcements.',
    });
  }
};

// ================================
// ADMIN GET ALL (includes private Zoom links)
// ================================

export const getAdminAnnouncements = async (_req: Request, res: Response) => {
  try {
    const records = await Announcement.find().sort({
      pinned: -1,
      createdAt: -1,
    });
    const announcements = records.map((record) => {
      const data = record.toObject();
      const eventContent = splitMeetingLink(data.message);
      return {
        ...data,
        message: eventContent.message,
        meetingJoinUrl: eventContent.meetingJoinUrl,
      };
    });

    res.status(200).json({ success: true, announcements });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to load announcements.',
    });
  }
};

// ================================
// APPROVED MEMBER EVENTS
// ================================

export const getMemberEvents = async (_req: Request, res: Response) => {
  try {
    const records = await Announcement.find({
      category: 'Event',
      active: { $ne: false },
    }).sort({ createdAt: -1 });
    const events = records.map((record) => {
      const data = record.toObject();
      const eventContent = splitMeetingLink(data.message);
      return {
        _id: data._id,
        title: data.title,
        message: eventContent.message,
        category: data.category,
        image: data.image,
        pinned: data.pinned,
        active: data.active,
        createdAt: data.createdAt,
        meetingJoinUrl: eventContent.meetingJoinUrl,
      };
    });

    res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, events });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to load member events.',
    });
  }
};

// ================================
// UPDATE
// ================================

export const updateAnnouncement = async (req: Request, res: Response) => {
  try {
    const existingAnnouncement = await Announcement.findById(req.params.id);

    if (!existingAnnouncement) {
      res
        .status(404)
        .json({ success: false, message: 'Announcement not found.' });
      return;
    }

    const category = req.body.category ?? existingAnnouncement.category;
    let meetingJoinUrl = splitMeetingLink(
      existingAnnouncement.message,
    ).meetingJoinUrl;

    if (req.body.meetingJoinUrl !== undefined) {
      const normalizedUrl = normalizeZoomJoinUrl(req.body.meetingJoinUrl);

      if (normalizedUrl === null) {
        res.status(400).json({
          success: false,
          message: 'Enter a valid HTTPS Zoom meeting link.',
        });
        return;
      }

      meetingJoinUrl = normalizedUrl;
    }

    if (category !== 'Event' && meetingJoinUrl) {
      res.status(400).json({
        success: false,
        message: 'Zoom meeting links can only be added to events.',
      });
      return;
    }

    if (req.body.pinned === true || req.body.pinned === 'true') {
      await Announcement.updateMany({}, { pinned: false });
    }

    const updateData: any = {};

    if (req.body.title !== undefined) updateData.title = req.body.title;

    if (req.body.message !== undefined) updateData.message = req.body.message;

    if (req.body.category !== undefined)
      updateData.category = req.body.category;

    if (
      req.body.message !== undefined ||
      req.body.category !== undefined ||
      req.body.meetingJoinUrl !== undefined
    ) {
      const message =
        req.body.message !== undefined
          ? req.body.message
          : splitMeetingLink(existingAnnouncement.message).message;
      updateData.message = combineMeetingLink(
        message,
        category === 'Event' ? meetingJoinUrl : '',
      );
    }

    if (req.body.active !== undefined) {
      updateData.active =
        req.body.active === true || req.body.active === 'true';
    }

    if (req.body.pinned !== undefined) {
      updateData.pinned =
        req.body.pinned === true || req.body.pinned === 'true';
    }

    // image upload
    if (req.body.image) {
      updateData.image = req.body.image;
    }

    if (req.body.images?.length) {
      updateData.image = req.body.images[0];
    }

    const updatedAnnouncement = await Announcement.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true },
    );

    if (!updatedAnnouncement) {
      res
        .status(404)
        .json({ success: false, message: 'Announcement not found.' });
      return;
    }

    const record = updatedAnnouncement.toObject();
    const eventContent = splitMeetingLink(record.message);

    res.status(200).json({
      success: true,
      announcement: {
        ...record,
        message: eventContent.message,
        meetingJoinUrl: eventContent.meetingJoinUrl,
      },
    });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to update announcement.',
    });
  }
};

// ================================
// DELETE
// ================================

export const deleteAnnouncement = async (req: Request, res: Response) => {
  try {
    await Announcement.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
    });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to delete announcement.',
    });
  }
};
