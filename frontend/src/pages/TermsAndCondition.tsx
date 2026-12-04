const sections = [
  {
    title: "1. About these terms",
    paragraphs: [
      "These Terms and Conditions apply when you visit or use the Ajangbile Heritage website, submit a membership application, request an online member account, book a consultation, or place an order through our shop.",
      "By using the website or submitting a form or order, you agree to these terms. If you do not agree, please do not use the relevant service.",
    ],
  },
  {
    title: "2. Membership applications and accounts",
    paragraphs: [
      "Submitting a membership application does not guarantee admission. Applications are reviewed by the Membership Committee, and applicants will be contacted using the details they provide.",
      "Online member accounts are subject to the approval process shown on the website. Keep your login credentials private and notify us if you believe your account has been used without your permission.",
      "You are responsible for providing accurate, current information and for updating it when it changes. Do not impersonate another person or submit information or documents that you are not authorized to provide.",
    ],
  },
  {
    title: "3. Fees and payments",
    paragraphs: [
      "Fees and prices are displayed before you submit a payment. Application processing fees and membership initiation payments are separate charges where both are presented in the relevant flow.",
      "Card payments are processed through Stripe Checkout. Ajangbile Heritage does not receive or store your full card details. Your payment is also subject to Stripe's terms and policies.",
      "If you choose bank transfer, follow the instructions shown on the website and submit a clear payment receipt where requested. A transfer remains pending until it has been reviewed and verified by the administration. Submitting a receipt alone does not confirm payment.",
      "Do not make a duplicate payment if a checkout page or confirmation appears delayed. Contact us with your transaction details so we can check the payment status.",
    ],
  },
  {
    title: "4. Shop orders and delivery",
    paragraphs: [
      "Product availability, prices, shipping options, and any applicable charges are shown during checkout. An order is subject to confirmation and product availability.",
      "For bank-transfer orders, the order may remain pending while the payment is reviewed. Delivery arrangements begin after the order and payment have been confirmed. Contact us if you need help with an order or delivery.",
    ],
  },
  {
    title: "5. Consultations and website content",
    paragraphs: [
      "Consultation descriptions and educational materials are provided to explain the services offered. They do not replace professional medical, legal, financial, or other regulated advice.",
      "Unless stated otherwise, website text, images, logos, and other materials belong to Ajangbile Heritage or are used with permission. Do not copy, redistribute, or commercially use them without authorization.",
    ],
  },
  {
    title: "6. Acceptable use",
    paragraphs: [
      "Use the website lawfully and do not interfere with its security or operation. Do not attempt unauthorized access, introduce malicious code, misuse forms or payment flows, or submit unlawful, deceptive, abusive, or infringing material.",
      "We may restrict access where reasonably necessary to protect users, the website, or our services, or to comply with applicable law.",
    ],
  },
  {
    title: "7. External services and availability",
    paragraphs: [
      "The website may rely on third-party services for payments, hosting, communications, media, or analytics. Those services may be subject to their own terms and privacy practices.",
      "We work to keep the website available and accurate, but online services may occasionally be interrupted or contain errors. We may update website content or features as our services develop.",
    ],
  },
  {
    title: "8. Privacy",
    paragraphs: [
      "Our handling of personal information is described in the Privacy Policy. Information submitted for membership, orders, payments, or consultations is used to review and provide the requested service, communicate with you, and maintain appropriate records.",
    ],
  },
  {
    title: "9. Changes and contact",
    paragraphs: [
      "We may update these terms when our services or applicable requirements change. The current version will be published on this page.",
      "For questions about these terms, an application, an order, or a payment, contact Ajangbile Heritage through the Contact page at ajangbileheritage.com/contact.",
    ],
  },
];

const TermsAndCondition = () => (
  <main className="min-h-screen bg-[#faf8f3] px-5 py-12 text-[#243128] sm:py-16">
    <article className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-sm sm:p-12">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#92713d]">
        Ajangbile Heritage
      </p>
      <h1 className="mt-3 text-3xl font-bold leading-tight text-[#284b36] sm:text-4xl">
        Terms and Conditions
      </h1>
      <p className="mt-5 leading-8 text-gray-600">
        These terms explain the conditions for using our website and the
        membership, payment, consultation, and shop services available here.
      </p>

      <div className="mt-10 space-y-8">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="text-xl font-semibold text-[#284b36]">
              {section.title}
            </h2>
            <div className="mt-3 space-y-3 text-[15px] leading-7 text-gray-700">
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </article>
  </main>
);

export default TermsAndCondition;
