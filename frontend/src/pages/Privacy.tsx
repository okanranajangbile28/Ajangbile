import { useState } from "react";

const Privacy = () => {
  const [showContact, setShowContact] = useState(false);

  const sections = [
    {
      title: "1. Information We Collect",
      content: [
        "We may collect personal information that you voluntarily provide when contacting us, booking consultations, placing orders, registering for membership, or using other services on our website.",
        "This information may include your name, email address, phone number, delivery details, and information necessary to process your requests.",
        "We may also collect technical information such as device type, browser information, pages visited, and website interaction data, subject to applicable privacy and consent requirements.",
      ],
    },
    {
      title: "2. How We Use Your Information",
      content: [
        "We use personal information to respond to enquiries, provide requested services, manage orders, process membership applications, communicate important updates, and maintain website security.",
        "Where permitted, we also use website analytics to understand visitor activity and improve our website content and services.",
      ],
    },
    {
      title: "3. Google Analytics and Cookies",
      content: [
        "Our website is preparing to use Google Analytics 4, a website analytics service provided by Google, to help us understand website traffic, popular pages, visitor engagement, and approximate geographic locations.",
        "Where consent is required, optional analytics tracking will only be activated after you give permission. You will be able to reject optional analytics cookies and change your preferences.",
        "Analytics information may be processed by Google in accordance with its applicable privacy terms.",
      ],
    },
    {
      title: "4. Payments and Transactions",
      content: [
        "When you make payments or purchase services, relevant transaction information may be processed by our payment service providers or through the payment methods offered on our website.",
        "We use transaction records to confirm payments, fulfil orders, and maintain appropriate financial records.",
      ],
    },
    {
      title: "5. Membership and Consultation Information",
      content: [
        "Information submitted through membership registration, applications, and consultation forms is used to review requests, communicate with applicants, and deliver the requested services.",
        "We aim to limit access to such information to authorized persons who need it for legitimate organizational purposes.",
      ],
    },
    {
      title: "6. Information Sharing",
      content: [
        "We may share information with service providers where necessary to operate our website, process payments, deliver services, or comply with applicable legal obligations.",
        "We do not authorize third parties to use personal information for unrelated purposes without an appropriate legal basis.",
      ],
    },
    {
      title: "7. Data Security and Retention",
      content: [
        "We take reasonable organizational and technical measures to protect personal information against unauthorized access, misuse, alteration, or disclosure.",
        "We retain personal information only for as long as reasonably necessary for the purposes described in this policy or as required by applicable law.",
      ],
    },
    {
      title: "8. Your Privacy Rights",
      content: [
        "Depending on applicable law, you may have rights to request access to, correction of, or deletion of your personal information, and to object to or withdraw consent for certain processing.",
        "You may contact us to make a privacy-related request.",
      ],
    },
    {
      title: "9. Third-Party Websites",
      content: [
        "Our website may contain links to external websites and social media platforms. Their privacy practices are governed by their own policies.",
      ],
    },
    {
      title: "10. Changes to This Policy",
      content: [
        "We may update this Privacy Policy when our services, technology, or legal obligations change. Updated information will be published on this page.",
      ],
    },
  ];

  return (
    <main
      style={{
        backgroundColor: "#faf8f3",
        color: "#243128",
        minHeight: "100vh",
        padding: "48px 20px 80px",
      }}
    >
      <div
        style={{
          maxWidth: "900px",
          margin: "0 auto",
          backgroundColor: "#ffffff",
          borderRadius: "16px",
          padding: "clamp(24px, 5vw, 56px)",
          boxShadow: "0 8px 30px rgba(0,0,0,0.06)",
        }}
      >
        <p
          style={{
            color: "#92713d",
            fontWeight: 700,
            letterSpacing: "2px",
            fontSize: "12px",
            textTransform: "uppercase",
          }}
        >
          Ajangbile Heritage
        </p>

        <h1
          style={{
            fontSize: "clamp(30px, 5vw, 44px)",
            margin: "12px 0",
            lineHeight: 1.2,
          }}
        >
          Privacy Policy
        </h1>

        <p style={{ color: "#66736a", lineHeight: 1.8 }}>
          This Privacy Policy explains how Ajangbile Heritage collects, uses,
          and protects personal information when you visit our website or use
          our services.
        </p>

        <p style={{ color: "#66736a", marginBottom: "36px" }}>
          Website: www.ajangbileheritage.com
        </p>

        {sections.map((section) => (
          <section key={section.title} style={{ marginBottom: "32px" }}>
            <h2
              style={{
                fontSize: "21px",
                color: "#284b36",
                marginBottom: "12px",
              }}
            >
              {section.title}
            </h2>

            {section.content.map((paragraph, index) => (
              <p
                key={index}
                style={{
                  lineHeight: 1.85,
                  color: "#47554b",
                  marginBottom: "12px",
                }}
              >
                {paragraph}
              </p>
            ))}
          </section>
        ))}

        <section
          style={{
            borderTop: "1px solid #e5e8e3",
            paddingTop: "28px",
            marginTop: "32px",
          }}
        >
          <h2 style={{ color: "#284b36" }}>11. Contact Us</h2>

          <p style={{ lineHeight: 1.8 }}>
            For questions about this Privacy Policy or requests concerning your
            personal information, please contact Ajangbile Heritage through our
            website.
          </p>

          <button
            type="button"
            onClick={() => setShowContact(!showContact)}
            style={{
              backgroundColor: "#284b36",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              padding: "12px 20px",
              cursor: "pointer",
              marginTop: "8px",
            }}
          >
            {showContact ? "Hide Contact Details" : "Contact Information"}
          </button>

          {showContact && (
            <div
              style={{
                marginTop: "16px",
                padding: "16px",
                backgroundColor: "#f3f6f1",
                borderRadius: "8px",
              }}
            >
              <p>
                Website:{" "}
                <a href="https://www.ajangbileheritage.com/contact">
                  www.ajangbileheritage.com/contact
                </a>
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
};

export default Privacy;
