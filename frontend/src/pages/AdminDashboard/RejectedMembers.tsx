import { useEffect, useState } from "react";
import axios from "axios";

interface RejectedBy {
  _id?: string;
  name?: string;
  email?: string;
}

interface Member {
  _id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  occupation: string;
  state: string;
  photo?: string;
  rejectedAt?: string | null;
  rejectedBy?: RejectedBy | string | null;
}

const RejectedMembers = () => {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchRejectedMembers = async () => {
    setLoading(true);
    setError("");

    try {
      const token = localStorage.getItem("token");

      if (!token) {
        throw new Error("Administrator login required.");
      }

      const res = await axios.get(
        `${import.meta.env.VITE_SERVER_URL}/api/ogboni/rejected`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          withCredentials: true,
        },
      );

      setMembers(res.data.members || []);
    } catch (err) {
      console.error("Failed to fetch rejected members:", err);
      setError(
        "Unable to load rejected members. Please check your login and try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRejectedMembers();
  }, []);

  const formatDate = (date?: string | null) => {
    if (!date) return "Date unavailable";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Date unavailable";
    }

    return parsedDate.toLocaleString();
  };

  const getAdminName = (rejectedBy?: RejectedBy | string | null) => {
    if (!rejectedBy) return "Administrator information unavailable";

    if (typeof rejectedBy === "string") {
      return "Administrator recorded";
    }

    return (
      rejectedBy.name ||
      rejectedBy.email ||
      "Administrator information unavailable"
    );
  };

  return (
    <div className="p-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-red-700">Rejected Members</h1>
          <p className="text-gray-600 mt-2">
            Review Ogboni account applications that have been rejected.
          </p>
        </div>

        <button
          onClick={fetchRejectedMembers}
          disabled={loading}
          className="bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white px-5 py-3 rounded-lg font-semibold"
        >
          {loading ? "Refreshing..." : "Refresh List"}
        </button>
      </div>

      <div className="bg-white rounded-xl shadow p-6 mb-6">
        <p className="text-gray-500 text-sm">Total rejected applications</p>
        <p className="text-3xl font-bold text-red-700 mt-1">{members.length}</p>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl shadow p-8">
          <p className="text-gray-600">Loading rejected members...</p>
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 rounded-xl p-6">
          <p className="text-red-700">{error}</p>
          <button
            onClick={fetchRejectedMembers}
            className="mt-4 bg-red-700 hover:bg-red-800 text-white px-5 py-2 rounded-lg"
          >
            Try Again
          </button>
        </div>
      ) : members.length === 0 ? (
        <div className="bg-white rounded-xl shadow p-8">
          <h2 className="text-xl font-semibold text-gray-800">
            No rejected applications
          </h2>
          <p className="text-gray-600 mt-2">
            Rejected Ogboni account applications will appear here.
          </p>
        </div>
      ) : (
        members.map((member) => (
          <div
            key={member._id}
            className="bg-white rounded-2xl shadow-lg p-6 mb-6 flex flex-col md:flex-row gap-6"
          >
            <div>
              {member.photo ? (
                <img
                  src={member.photo}
                  alt={member.fullName || member.username}
                  className="w-36 h-36 rounded-xl object-cover border"
                />
              ) : (
                <div className="w-36 h-36 rounded-xl bg-gray-200 flex items-center justify-center text-gray-500">
                  No Photo
                </div>
              )}
            </div>

            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold text-purple-900">
                  {member.fullName || "Name unavailable"}
                </h2>

                <span className="bg-red-100 text-red-700 text-sm font-semibold px-3 py-1 rounded-full">
                  Rejected
                </span>
              </div>

              <div className="grid md:grid-cols-2 gap-3 mt-5 text-gray-700">
                <p>
                  <strong>Username:</strong> {member.username || "N/A"}
                </p>

                <p>
                  <strong>Email:</strong> {member.email || "N/A"}
                </p>

                <p>
                  <strong>Phone:</strong> {member.phoneNumber || "N/A"}
                </p>

                <p>
                  <strong>Occupation:</strong> {member.occupation || "N/A"}
                </p>

                <p>
                  <strong>State:</strong> {member.state || "N/A"}
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-gray-200 space-y-2">
                <p className="text-sm text-gray-700">
                  <strong>Rejection date:</strong>{" "}
                  {formatDate(member.rejectedAt)}
                </p>

                <p className="text-sm text-gray-700">
                  <strong>Rejected by:</strong>{" "}
                  {getAdminName(member.rejectedBy)}
                </p>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
};

export default RejectedMembers;
