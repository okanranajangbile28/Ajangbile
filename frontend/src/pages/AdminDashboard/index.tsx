import { useState } from "react";

import Sidebar from "./Sidebar";
import TopNavbar from "./TopNavbar";
import DashboardHome from "./DashboardHome";

import OgboniMembers from "./OgboniMembers";
import OgboniAccountApplications from "./OgboniAccountApplications";

import PendingApplications from "./PendingApplications";
import MembershipApplications from "./MembershipApplications";
import ApprovedMembers from "./ApprovedMembers";
import PaidMembers from "./PaidMembers";
import RejectedMembers from "./RejectedMembers";

import AdminProductsPage from "../AdminProductsPage";
import AdminOrdersPage from "../AdminOrdersPage";

import Consultations from "./Consultations";
import InitiationPayments from "./InitiationPayments";
import AllPricing from "./AllPricing";

import EmailCenter from "./EmailCenter";
import Analytics from "./Analytics.tsx";
import Announcements from "./Announcements";
import Settings from "./Settings";
import BlogCMS from "./BlogCMS";
import OgboniBlogCMS from "./OgboniBlogCMS";
import IlediOgboniPost from "./IlediOgboniPost";

const AdminDashboard = () => {
  const [active, setActive] = useState("Dashboard");

  const renderContent = () => {
    switch (active) {
      case "Dashboard":
        return <DashboardHome />;

      case "Ogboni Members":
        return <OgboniMembers />;

      case "Ogboni Account Applications":
        return <OgboniAccountApplications />;

      case "Membership Applications":
        return <MembershipApplications />;

      case "Pending Applications":
        return <PendingApplications />;

      case "Approved Applicants":
        return <ApprovedMembers />;

      case "Paid Members":
        return <PaidMembers />;

      case "Rejected Applicants":
        return <RejectedMembers />;

      case "Products":
        return <AdminProductsPage />;

      case "Orders":
        return <AdminOrdersPage />;

      case "Consultations":
        return <Consultations />;

      case "Initiation Payments":
        return <InitiationPayments />;

      case "All Pricing":
        return <AllPricing />;

      case "Blog CMS":
        return <BlogCMS />;

      case "Ogboni Blog CMS":
        return <OgboniBlogCMS />;

      case "Analytics":
        return <Analytics />;

      case "Email Center":
        return <EmailCenter />;

      case "Announcements & Updates":
        return <Announcements />;

      case "Iledi Ogboni Post":
        return <IlediOgboniPost />;

      case "Settings":
        return <Settings />;

      default:
        return <DashboardHome />;
    }
  };

  return (
    <div className="flex h-screen bg-gray-100">
      <Sidebar active={active} setActive={setActive} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <TopNavbar title={active} />

        <div className="flex-1 overflow-y-auto bg-gray-50">
          {renderContent()}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
