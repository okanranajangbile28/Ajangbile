import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export const SITE_ORIGIN = 'https://ajangbileheritage.com';
const SITE_NAME = 'Ajangbile Heritage';
const DEFAULT_IMAGE = `${SITE_ORIGIN}/images/ajangbile-logo.png`;
const COAFN_LOGO = `${SITE_ORIGIN}/images/coafn-logo.png`;

type Breadcrumb = {
  name: string;
  path: string;
};

type SeoMetadata = {
  title: string;
  description: string;
  canonicalPath: string;
  robots?: 'index, follow' | 'noindex, follow';
  pageType?: string;
  openGraphType?: 'website' | 'article';
  image?: string;
  imageAlt?: string;
  breadcrumbs?: Breadcrumb[];
  jsonLd?: Record<string, unknown>[];
};

type StaticSeoMetadata = Omit<SeoMetadata, 'canonicalPath'>;

const publicPages: Record<string, StaticSeoMetadata> = {
  '/': {
    title: 'Ajangbile Heritage | Yoruba Heritage, Ifa and Ogboni',
    description:
      'Explore Yoruba heritage, Ifa, Ogboni, cultural education and consultations from Ajangbile Heritage in Abeokuta, Nigeria.',
    pageType: 'WebPage',
  },
  '/about': {
    title: 'About Ajangbile Heritage | Yoruba Culture and Tradition',
    description:
      'Learn about Ajangbile Heritage and its work sharing Yoruba culture, Ifa, Ogboni traditions and African heritage.',
    pageType: 'AboutPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
    ],
  },
  '/contact': {
    title: 'Contact Ajangbile Heritage | Abeokuta, Nigeria',
    description:
      'Contact Ajangbile Heritage in Abeokuta, Ogun State, Nigeria, for questions about Yoruba heritage, services and membership.',
    pageType: 'ContactPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ],
  },
  '/faq': {
    title: 'Frequently Asked Questions | Ajangbile Heritage',
    description:
      'Find answers to common questions about Ajangbile Heritage, Yoruba traditions, Ifa, Ogboni and membership applications.',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'FAQ', path: '/faq' },
    ],
  },
  '/ifa': {
    title: 'Ifa Tradition and Yoruba Spiritual Heritage | Ajangbile Heritage',
    description:
      'Explore publicly shared information about Ifa, Yoruba spiritual wisdom and consultations with Ajangbile Heritage.',
    pageType: 'AboutPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Ifa', path: '/ifa' },
    ],
  },
  '/ogboni': {
    title: 'Confederation of Ogboni Aborigine Fraternity of Nigeria | COAFN',
    description:
      'Learn about the Confederation of Ogboni Aborigine Fraternity of Nigeria (COAFN), its connection to Ajangbile Heritage and Yoruba Ogboni heritage.',
    pageType: 'AboutPage',
    image: COAFN_LOGO,
    imageAlt: 'Confederation of Ogboni Aborigine Fraternity of Nigeria logo',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'COAFN', path: '/ogboni' },
    ],
  },
  '/ogboni-blog': {
    title: 'Ogboni Articles | COAFN | Ajangbile Heritage',
    description:
      'Read publicly published articles about Ogboni, Yoruba heritage, tradition and culture from Ajangbile Heritage.',
    pageType: 'CollectionPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'COAFN', path: '/ogboni' },
      { name: 'Ogboni Articles', path: '/ogboni-blog' },
    ],
  },
  '/tourism': {
    title: 'Yoruba Heritage Tourism in Nigeria | Ajangbile Heritage',
    description:
      'Discover Yoruba heritage destinations, historic landmarks and cultural places in Ogun and other parts of southwestern Nigeria.',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Tourism', path: '/tourism' },
    ],
  },
  '/consultation': {
    title: 'Ifa Consultation | Ajangbile Heritage',
    description:
      'Learn about confidential Ifa consultation services offered by Ajangbile Heritage and how to book a consultation.',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Consultation', path: '/consultation' },
    ],
  },
  '/iledi-ajangbile': {
    title: 'Iledi Ajangbile | Members Portal',
    description:
      'Visit the Iledi Ajangbile member portal to log in or create an account after membership approval.',
    robots: 'noindex, follow',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Member access', path: '/ogboni-membership-check' },
    ],
  },
  '/become-member': {
    title: 'Membership Application | Ajangbile Heritage',
    description:
      'Review the membership application information and begin an application with Ajangbile Heritage.',
    robots: 'noindex, follow',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Membership application', path: '/ogboni-membership-check' },
    ],
  },
  '/shop': {
    title: 'Shop | Ajangbile Heritage',
    description:
      'Browse books and cultural products available from Ajangbile Heritage.',
    pageType: 'CollectionPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Shop', path: '/shop' },
    ],
  },
  '/blog': {
    title: 'Yoruba Heritage, Ifa and Ogboni Articles | Ajangbile Heritage',
    description:
      'Read Ajangbile Heritage articles about Yoruba culture, Ifa, Ogboni, African spirituality and traditional knowledge.',
    pageType: 'CollectionPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog' },
    ],
  },
  '/privacy': {
    title: 'Privacy Policy | Ajangbile Heritage',
    description:
      'Read the Ajangbile Heritage privacy policy and learn how information is handled when using this website.',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Privacy Policy', path: '/privacy' },
    ],
  },
  '/terms-of-use': {
    title: 'Terms and Conditions | Ajangbile Heritage',
    description:
      'Read the terms and conditions for using the Ajangbile Heritage website and its services.',
    pageType: 'WebPage',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Terms and Conditions', path: '/terms-of-use' },
    ],
  },
};

export const PUBLIC_SEO_PATHS = Object.keys(publicPages).filter(
  (path) => publicPages[path].robots !== 'noindex, follow',
);

const privateRoutePrefixes = [
  '/admin',
  '/admin-login',
  '/admin-forgot-password',
  '/admin-reset-password',
  '/ogboni-admin',
  '/ogboni-community',
  '/ogboni-dashboard',
  '/ogboni-edit-profile',
  '/ogboni-login',
  '/ogboni-reset-password',
  '/signup',
  '/login',
  '/forgot-password',
  '/member-account-approval',
  '/member-profile',
  '/member-directory',
  '/heritage-learning',
  '/gallery',
  '/notifications',
  '/member-settings',
  '/announcements',
  '/weekly-updates',
  '/events',
  '/ogboni-membership-check',
  '/iledi-ajangbile',
  '/become-member',
  '/cart',
  '/checkout',
  '/order-success',
  '/payment-success',
  '/bank-transfer-payment',
  '/bank-transfer-success',
  '/shop-bank-transfer-payment',
  '/shop-bank-transfer-success',
  '/consultation-payment-success',
  '/application-fee-success',
  '/application-success',
];

export const STATIC_NOINDEX_PATHS = [
  '/admin',
  '/admin-login',
  '/admin-forgot-password',
  '/admin-reset-password',
  '/ogboni-admin',
  '/ogboni-community',
  '/ogboni-dashboard',
  '/ogboni-edit-profile',
  '/signup',
  '/login',
  '/ogboni-login',
  '/forgot-password',
  '/ogboni-reset-password',
  '/member-account-approval',
  '/member-profile',
  '/member-directory',
  '/heritage-learning',
  '/gallery',
  '/notifications',
  '/member-settings',
  '/announcements',
  '/weekly-updates',
  '/events',
  '/ogboni-membership-check',
  '/iledi-ajangbile',
  '/become-member',
  '/admin/products',
  '/admin/products/create',
  '/admin/products/edit',
  '/admin/orders',
  '/admin/blog',
  '/admin/blog/editor',
  '/cart',
  '/checkout',
  '/order-success',
  '/payment-success',
  '/bank-transfer-payment',
  '/bank-transfer-success',
  '/shop-bank-transfer-payment',
  '/shop-bank-transfer-success',
  '/consultation-payment-success',
  '/application-fee-success',
  '/application-success',
];

export const normalizeCanonicalPath = (pathname: string): string => {
  const pathOnly = pathname.split(/[?#]/, 1)[0] || '/';
  const withLeadingSlash = pathOnly.startsWith('/')
    ? pathOnly
    : `/${pathOnly}`;
  const normalized = withLeadingSlash.toLowerCase().replace(/\/+$/, '');

  return normalized || '/';
};

export const getCanonicalUrl = (pathname: string): string =>
  `${SITE_ORIGIN}${normalizeCanonicalPath(pathname)}`;

export const normalizeSeoDescription = (value: string): string => {
  const normalized = value.replace(/\s+/g, ' ').trim();

  if (normalized.length <= 160) {
    return normalized;
  }

  const shortened = normalized.slice(0, 157);
  const lastSpace = shortened.lastIndexOf(' ');

  return `${shortened.slice(0, lastSpace > 100 ? lastSpace : 157).trimEnd()}...`;
};

const isPrivateRoute = (pathname: string): boolean => {
  const normalized = normalizeCanonicalPath(pathname);

  return privateRoutePrefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
};

export const getRouteMetadata = (pathname: string): StaticSeoMetadata => {
  const normalized = normalizeCanonicalPath(pathname);
  const publicMetadata = publicPages[normalized];

  if (publicMetadata) {
    return publicMetadata;
  }

  if (normalized.startsWith('/blog/')) {
    return {
      title: 'Article | Ajangbile Heritage',
      description: 'Read an article from Ajangbile Heritage.',
      pageType: 'Article',
    };
  }

  if (normalized.startsWith('/ogboni-blog/')) {
    return {
      title: 'Ogboni Article | Ajangbile Heritage',
      description: 'Read a publicly published Ogboni article.',
      pageType: 'Article',
    };
  }

  if (normalized.startsWith('/shop/')) {
    return {
      title: 'Product | Ajangbile Heritage',
      description: 'View a product from Ajangbile Heritage.',
      pageType: 'WebPage',
    };
  }

  return {
    title: isPrivateRoute(normalized)
      ? `Ajangbile Heritage | Private Page`
      : 'Page Not Found | Ajangbile Heritage',
    description: 'Ajangbile Heritage website page.',
    pageType: 'WebPage',
    robots: 'noindex, follow',
  };
};

const setMetaTag = (
  selector: string,
  attributeName: 'name' | 'property',
  key: string,
  content: string,
): void => {
  let element = document.head.querySelector<HTMLMetaElement>(selector);

  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attributeName, key);
    document.head.appendChild(element);
  }

  element.content = content;
};

const getDateTime = (value: unknown): string | undefined => {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    return undefined;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
};

const getPublicHttpsImage = (value?: string): string | undefined => {
  if (!value) {
    return undefined;
  }

  try {
    const image = new URL(value);

    if (image.protocol !== 'https:' || image.username || image.password) {
      return undefined;
    }

    return image.toString();
  } catch {
    return undefined;
  }
};

export const createBlogPostingSchema = (input: {
  title: string;
  description: string;
  url: string;
  image?: string;
  author?: string;
  datePublished?: unknown;
  dateModified?: unknown;
}): Record<string, unknown> => {
  const published = getDateTime(input.datePublished);
  const modified = getDateTime(input.dateModified);
  const authorName = input.author?.trim() || SITE_NAME;
  const image = getPublicHttpsImage(input.image);

  return {
    '@type': 'BlogPosting',
    '@id': `${input.url}#article`,
    headline: input.title,
    description: input.description,
    mainEntityOfPage: input.url,
    ...(image ? { image } : {}),
    ...(published ? { datePublished: published } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: {
      '@type': authorName === SITE_NAME ? 'Organization' : 'Person',
      name: authorName,
    },
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  };
};

export const getJsonLd = (metadata: SeoMetadata, canonicalUrl: string) => {
  const coafnId = `${SITE_ORIGIN}/ogboni#organization`;
  const isCoafnPage = canonicalUrl === `${SITE_ORIGIN}/ogboni`;
  const pageNode: Record<string, unknown> = {
    '@type': metadata.pageType || 'WebPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: metadata.title,
    description: metadata.description,
    inLanguage: 'en',
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    about: isCoafnPage
      ? { '@id': coafnId }
      : { '@id': `${SITE_ORIGIN}/#organization` },
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  };

  if (isCoafnPage) {
    pageNode.mainEntity = { '@id': coafnId };
    pageNode.relatedLink = `${SITE_ORIGIN}/ogboni-membership-check`;
  }

  const breadcrumbs = metadata.breadcrumbs?.length
    ? [
        {
          '@type': 'BreadcrumbList',
          itemListElement: metadata.breadcrumbs.map((breadcrumb, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: breadcrumb.name,
            item: getCanonicalUrl(breadcrumb.path),
          })),
        },
      ]
    : [];

  const extraSchemas = metadata.jsonLd ?? [];
  const organization = {
    '@type': 'Organization',
    '@id': `${SITE_ORIGIN}/#organization`,
    name: SITE_NAME,
    alternateName: 'Okanran Ajangbile',
    url: `${SITE_ORIGIN}/`,
    logo: {
      '@type': 'ImageObject',
      url: DEFAULT_IMAGE,
    },
    email: 'admin@ajangbileheritage.com',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'No. 1 Osara Street, Ode-Eran, Obantoko',
      addressLocality: 'Abeokuta',
      addressRegion: 'Ogun State',
      addressCountry: 'NG',
    },
  };
  const coafn = {
    '@type': 'Organization',
    '@id': coafnId,
    name: 'Confederation of Ogboni Aborigine Fraternity of Nigeria',
    alternateName: 'COAFN',
    url: `${SITE_ORIGIN}/ogboni`,
    logo: {
      '@type': 'ImageObject',
      url: COAFN_LOGO,
    },
    subjectOf: { '@id': `${SITE_ORIGIN}/ogboni#webpage` },
  };
  const website = {
    '@type': 'WebSite',
    '@id': `${SITE_ORIGIN}/#website`,
    url: `${SITE_ORIGIN}/`,
    name: SITE_NAME,
    inLanguage: 'en',
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      coafn,
      website,
      pageNode,
      ...breadcrumbs,
      ...extraSchemas,
    ],
  };
};

export const SeoHead = (metadata: SeoMetadata) => {
  const {
    title,
    description,
    canonicalPath,
    robots = 'index, follow',
    image = DEFAULT_IMAGE,
    imageAlt = SITE_NAME,
    openGraphType = 'website',
  } = metadata;
  const canonicalUrl = getCanonicalUrl(canonicalPath);
  const metaDescription = normalizeSeoDescription(description);
  const safeImage = (() => {
    try {
      const parsed = new URL(image);
      return parsed.protocol === 'https:' ? parsed.toString() : DEFAULT_IMAGE;
    } catch {
      return DEFAULT_IMAGE;
    }
  })();

  useEffect(() => {
    document.title = title;

    setMetaTag(
      'meta[name="description"]',
      'name',
      'description',
      metaDescription,
    );
    setMetaTag('meta[name="robots"]', 'name', 'robots', robots);
    setMetaTag(
      'meta[property="og:type"]',
      'property',
      'og:type',
      openGraphType,
    );
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
    setMetaTag(
      'meta[property="og:description"]',
      'property',
      'og:description',
      metaDescription,
    );
    setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    setMetaTag(
      'meta[property="og:site_name"]',
      'property',
      'og:site_name',
      SITE_NAME,
    );
    setMetaTag('meta[property="og:locale"]', 'property', 'og:locale', 'en_NG');
    setMetaTag('meta[property="og:image"]', 'property', 'og:image', safeImage);
    setMetaTag(
      'meta[property="og:image:alt"]',
      'property',
      'og:image:alt',
      imageAlt,
    );
    setMetaTag(
      'meta[name="twitter:card"]',
      'name',
      'twitter:card',
      'summary_large_image',
    );
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    setMetaTag(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      metaDescription,
    );
    setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', safeImage);

    let canonical = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );

    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }

    canonical.href = canonicalUrl;

    let structuredData = document.head.querySelector<HTMLScriptElement>(
      '#seo-json-ld',
    );

    if (!structuredData) {
      structuredData = document.createElement('script');
      structuredData.id = 'seo-json-ld';
      structuredData.type = 'application/ld+json';
      document.head.appendChild(structuredData);
    }

    structuredData.textContent = JSON.stringify(
      getJsonLd({ ...metadata, description: metaDescription }, canonicalUrl),
    );
  }, [
    canonicalUrl,
    imageAlt,
    metaDescription,
    metadata,
    openGraphType,
    robots,
    safeImage,
    title,
  ]);

  return null;
};

export const RouteSeoManager = () => {
  const { pathname } = useLocation();

  return <SeoHead {...getRouteMetadata(pathname)} canonicalPath={pathname} />;
};
