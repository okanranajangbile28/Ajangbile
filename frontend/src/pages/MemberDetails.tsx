import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  User,
  MapPin,
  BriefcaseBusiness,
  Crown,
  Camera,
  LoaderCircle,
} from "lucide-react";

import MemberPortalLayout from "../components/member/MemberPortalLayout";

interface Member {
  _id?: string;
  username?: string;
  fullName?: string;
  email?: string;
  phoneNumber?: string;
  occupation?: string;
  chiefTitle?: string;
  ChiefTitle?: string;
  chieftaincyTitle?: string;
  city?: string;
  state?: string;
  lga?: string;
  photo?: string;
  profilePhoto?: string;
  photoUrl?: string;
  bio?: string;
  gender?: string;
  interests?: string[] | string;
  [key: string]: unknown;
}

export default function MemberDetails() {
  const { id } = useParams<{ id: string }>();

  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [photoOpen, setPhotoOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadMember() {
      if (!id) {
        setError("Member ID is missing.");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError("");

        const token = localStorage.getItem("ogboniToken");
        if (!token) {
          throw new Error("Please log in as an approved member to view this profile.");
        }

        const response = await fetch(
          `${import.meta.env.VITE_SERVER_URL}/api/ogboni/directory`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            throw new Error("Your member session has expired. Please log in again.");
          }
          throw new Error("Unable to load member information.");
        }

        const result = await response.json();

        const members: Member[] = Array.isArray(result)
          ? result
          : Array.isArray(result?.members)
            ? result.members
            : Array.isArray(result?.data?.members)
              ? result.data.members
              : [];

        const selected = members.find(
          (item) =>
            String(item._id || item.username || "") === decodeURIComponent(id),
        );

        if (!selected) {
          throw new Error(
            "Member not found. The directory may not provide this member's ID.",
          );
        }

        if (!cancelled) {
          setMember(selected);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong loading this member.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadMember();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const photo = member?.photo || member?.profilePhoto || member?.photoUrl || "";

  const title =
    member?.chieftaincyTitle || member?.chiefTitle || member?.ChiefTitle || "";

  const location = [member?.city, member?.lga, member?.state]
    .filter(Boolean)
    .join(", ");

  const hiddenKeys = [
    "address",
    "homeAddress",
    "residentialAddress",
    "streetAddress",
    "password",
    "token",
    "secret",
    "reset",
    "verification",
    "private",
    "bank",
    "payment",
    "transaction",
  ];

  const excludedFields = new Set([
    "_id",
    "__v",
    "fullName",
    "username",
    "photo",
    "profilePhoto",
    "photoUrl",
    "profilePicture",
    "avatar",
    "occupation",
    "chiefTitle",
    "ChiefTitle",
    "chieftaincyTitle",
    "city",
    "state",
    "lga",
    "bio",
    "interests",
    "gender",
    "email",
    "phoneNumber",
    "phone",
  ]);

  const additionalDetails = member
    ? Object.entries(member).filter(([key, value]) => {
        const lowerKey = key.toLowerCase();

        return (
          !excludedFields.has(key) &&
          !hiddenKeys.some((hidden) =>
            lowerKey.includes(hidden.toLowerCase()),
          ) &&
          value !== null &&
          value !== undefined &&
          value !== "" &&
          typeof value !== "object"
        );
      })
    : [];

  return (
    <MemberPortalLayout>
      <div className="mx-auto min-h-screen max-w-5xl px-4 py-8">
        <Link
          to="/member-directory"
          className="mb-6 inline-flex items-center gap-2 rounded-lg border border-purple-200 bg-white px-4 py-2 text-sm font-semibold text-purple-900 hover:bg-purple-50"
        >
          <ArrowLeft size={18} />
          Back to Member Directory
        </Link>

        {loading ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-gray-600">
            <LoaderCircle className="animate-spin" size={24} />
            Loading member profile...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-white p-6">
            <h1 className="text-xl font-bold text-red-700">
              Unable to display member
            </h1>
            <p className="mt-2 text-gray-600">{error}</p>
          </div>
        ) : member ? (
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="h-2 bg-purple-900" />

            <div className="p-6 sm:p-9">
              <div className="flex flex-col gap-6 sm:flex-row">
                <button
                  type="button"
                  onClick={() => photo && setPhotoOpen(true)}
                  disabled={!photo}
                  aria-label="Enlarge member photo"
                  className="group relative h-48 w-48 shrink-0 self-center overflow-hidden rounded-2xl bg-purple-50 sm:self-start"
                >
                  {photo ? (
                    <>
                      <img
                        src={photo}
                        alt={member.fullName || "Member"}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-black/70 py-3 text-sm text-white">
                        <Camera size={16} />
                        View photo
                      </span>
                    </>
                  ) : (
                    <span className="flex h-full items-center justify-center text-purple-800">
                      <User size={64} />
                    </span>
                  )}
                </button>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <p className="text-xs font-bold uppercase tracking-widest text-purple-700">
                    Ogboni Member Profile
                  </p>

                  <h1 className="mt-3 break-words text-3xl font-bold text-purple-950">
                    {member.fullName || member.username || "Member"}
                  </h1>

                  {member.username && member.fullName && (
                    <p className="mt-2 text-gray-500">@{member.username}</p>
                  )}

                  {title && (
                    <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-purple-100 px-4 py-2 text-sm font-semibold text-purple-900">
                      <Crown size={16} />
                      {title}
                    </p>
                  )}

                  {member.occupation && (
                    <p className="mt-4 flex items-center justify-center gap-2 text-gray-700 sm:justify-start">
                      <BriefcaseBusiness
                        size={18}
                        className="text-purple-700"
                      />
                      {member.occupation}
                    </p>
                  )}

                  {location && (
                    <p className="mt-3 flex items-center justify-center gap-2 text-gray-600 sm:justify-start">
                      <MapPin size={18} className="text-purple-700" />
                      {location}
                    </p>
                  )}

                  {member.email && (
                    <p className="mt-3 break-words text-gray-700">
                      <strong>Email:</strong>{" "}
                      <a
                        href={`mailto:${member.email}`}
                        className="text-purple-800 hover:underline"
                      >
                        {member.email}
                      </a>
                    </p>
                  )}

                  {member.phoneNumber && (
                    <p className="mt-3 text-gray-700">
                      <strong>Phone:</strong>{" "}
                      <a
                        href={`tel:${member.phoneNumber}`}
                        className="text-purple-800 hover:underline"
                      >
                        {member.phoneNumber}
                      </a>
                    </p>
                  )}
                </div>
              </div>

              {member.bio && (
                <section className="mt-8 border-t border-gray-100 pt-6">
                  <h2 className="text-lg font-bold text-purple-950">
                    About This Member
                  </h2>
                  <p className="mt-3 whitespace-pre-wrap leading-7 text-gray-700">
                    {member.bio}
                  </p>
                </section>
              )}

              {member.interests && (
                <section className="mt-6 border-t border-gray-100 pt-6">
                  <h2 className="text-lg font-bold text-purple-950">
                    Interests
                  </h2>
                  <p className="mt-3 leading-7 text-gray-700">
                    {Array.isArray(member.interests)
                      ? member.interests.join(", ")
                      : member.interests}
                  </p>
                </section>
              )}

              {additionalDetails.length > 0 && (
                <section className="mt-6 border-t border-gray-100 pt-6">
                  <h2 className="text-lg font-bold text-purple-950">
                    Additional Details
                  </h2>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {additionalDetails.map(([key, value]) => (
                      <div
                        key={key}
                        className="rounded-xl border border-gray-200 bg-gray-50 p-4"
                      >
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                          {key
                            .replace(/([a-z])([A-Z])/g, "$1 $2")
                            .replace(/[_-]/g, " ")}
                        </p>
                        <p className="mt-2 break-words text-sm text-gray-800">
                          {String(value)}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {photoOpen && photo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged member photo"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setPhotoOpen(false)}
        >
          <button
            type="button"
            onClick={() => setPhotoOpen(false)}
            className="absolute right-5 top-5 rounded-lg bg-white/20 px-4 py-2 text-white hover:bg-white/30"
          >
            Close
          </button>

          <img
            src={photo}
            alt={`${member?.fullName || "Member"} enlarged photo`}
            className="max-h-[85vh] max-w-full rounded-xl object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </MemberPortalLayout>
  );
}
