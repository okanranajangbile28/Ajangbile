import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle, UserPlus } from "lucide-react";

function OgboniMembershipCheck() {
  return (
    <div className="min-h-screen bg-purple-950 text-white flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-2xl">
        {/* BACK TO OGBONI PAGE */}
        <Link
          to="/ogboni"
          className="inline-flex items-center gap-2 text-yellow-300 hover:text-yellow-400 mb-8 transition"
        >
          <ArrowLeft size={20} />
          Back to Ogboni
        </Link>

        {/* MEMBERSHIP QUESTION CARD */}
        <div className="bg-purple-900 border border-yellow-500 rounded-3xl p-8 md:p-12 text-center shadow-2xl">
          <h1 className="text-3xl md:text-4xl font-black text-yellow-400 mb-5">
            Are You an Ogboni Member?
          </h1>

          <p className="text-gray-300 text-lg leading-8 mb-10">
            Please confirm your membership status to continue. Select the option
            that applies to you.
          </p>

          <div className="grid gap-5">
            {/* EXISTING MEMBER */}
            <Link
              to="/iledi-ajangbile"
              className="flex items-center justify-center gap-3 bg-yellow-500 text-purple-950 font-bold text-lg px-6 py-5 rounded-xl hover:bg-yellow-400 transition"
            >
              <CheckCircle size={24} />
              Yes, I am an Ogboni member
            </Link>

            {/* NEW APPLICANT */}
            <Link
              to="/become-member"
              className="flex items-center justify-center gap-3 border-2 border-yellow-500 text-yellow-300 font-bold text-lg px-6 py-5 rounded-xl hover:bg-yellow-500 hover:text-purple-950 transition"
            >
              <UserPlus size={24} />
              No, I want to become a member
            </Link>
          </div>

          <p className="text-gray-400 text-sm mt-8">
            Membership applications and account access remain subject to
            administrative review and approval.
          </p>
        </div>
      </div>
    </div>
  );
}

export default OgboniMembershipCheck;
