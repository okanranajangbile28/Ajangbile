import { logSafeError, logSafeEvent } from './safeLog';
import twilio from 'twilio';

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!,
);

export const sendMembershipApprovalSMS = async ({
  phone,
  fullName,
  initiationDate,
  initiationTime,
  initiationVenue,
  initiationFee,
}: {
  phone: string;
  fullName: string;
  initiationDate?: Date;
  initiationTime?: string;
  initiationVenue?: string;
  initiationFee?: number;
}) => {
  try {
    const formattedDate = initiationDate
      ? new Date(initiationDate).toLocaleDateString('en-GB')
      : 'To Be Announced';

    const formattedFee = new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 0,
    }).format(initiationFee || 50000);

    const message = `Congratulations ${fullName}!

Your membership application has been APPROVED.

Initiation Date: ${formattedDate}
Time: ${initiationTime || 'TBA'}
Venue: ${initiationVenue || 'TBA'}

Initiation Fee: ${formattedFee}

For more information visit:
https://www.ajangbileheritage.com`;

    await client.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phone,
    });

    logSafeEvent('sendSMS.delivery_attempt_completed');
  } catch (err) {
    logSafeError("sendSMS.twilio_sms_error", err);
  }
};
