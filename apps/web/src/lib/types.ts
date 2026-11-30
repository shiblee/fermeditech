export interface Alternate {
  locale: string;
  path: string;
}

export interface MenuItem {
  id: string;
  label: string;
  href: string | null;
  external: boolean;
  children: MenuItem[];
}

export interface SiteData {
  locale: string;
  defaultLocale: string;
  languages: { code: string; locale: string; name: string }[];
  settings: {
    company: { name: string; legalName: string; kvkNumber: string; vatNumber: string; websiteUrl: string; logoUrl: string; faviconUrl: string };
    address: { street: string; postalCode: string; city: string; country: string };
    location: { lat: number; lng: number; zoom: number } | null;
    display: { partners: { sitewide: boolean } };
    contact: {
      customerServicePhone: string;
      customerServiceEmail: string;
      emergencyPhone: string;
      holidayPhone: string;
      holidayEmail: string;
      privacyEmail: string;
    };
    social: Record<string, string>;
    features: Record<string, boolean>;
    branding: { primary: string; navy: string; tech: string; accent: string; techText: string; light: string };
    texts: Record<string, string>;
  };
  menus: Record<string, MenuItem[]>;
  announcements: { id: string; severity: "INFO" | "WARNING" | "URGENT"; text: string; linkLabel: string; linkUrl: string }[];
  strings: Record<string, string>;
  /** Live paths of system pages in this locale, e.g. { home: "/nl", contact: "/nl/contact" }. */
  systemPaths: Record<string, string>;
}

export interface PublicSection {
  id: string;
  type: string;
  data: any;
}

export interface PublicPage {
  id: string;
  systemKey: string | null;
  template: string;
  locale: string;
  title: string;
  slug: string;
  summary: string | null;
  seo: { title?: string; description?: string; canonical?: string; ogTitle?: string; ogDescription?: string; ogImage?: string; robots?: string } | null;
  updatedAt: string;
  reviewedAt: string | null;
  sections: PublicSection[];
  alternates: Alternate[];
}
