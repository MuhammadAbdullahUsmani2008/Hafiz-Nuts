import VisitorPing from "@/components/VisitorPing";
import type { Metadata, Viewport } from "next";
import { Caveat, Inter, Playfair_Display } from "next/font/google";
import CartDrawer from "@/components/CartDrawer";
import Footer from "@/components/Footer";
import GoogleTagManager, {
  GoogleTagManagerNoscript,
} from "@/components/GoogleTagManager";
import Header from "@/components/Header";
import MetaPixel from "@/components/MetaPixel";
import TikTokPixel from "@/components/TikTokPixel";
import { CartProvider } from "@/context/CartContext";
import { SITE_URL } from "@/lib/catalog";
import { getCartCatalog } from "@/lib/catalogStore";
import { DEFAULT_OG_IMAGE, SITE_NAME } from "@/lib/seo";
import "./globals.css";

/**
 * Google Fonts are self-hosted by `next/font`, so there is no render-blocking
 * request to fonts.googleapis.com. The `variable` names are consumed by
 * `fontFamily` in `tailwind.config.ts`.
 */
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});

/*
 * Handwritten accent, used once in the hero. Caveat is a variable font (400-700).
 *
 * `preload: false` because the only element using it is hidden below `lg`, so a
 * preload would be fetched and discarded on every phone. It still loads on
 * demand, via `display: "swap"`, wherever the note is actually shown.
 */
const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-caveat",
  display: "swap",
  preload: false,
});

/*
 * `metadataBase` lets any route's metadata use relative URLs; the OG and
 * Twitter images below are absolute already, so they ignore it.
 *
 * `title.template` brands every child page's `<title>` ("Privacy Policy |
 * Hafiz Nuts"), so routes only state their own part. The `openGraph` and
 * `twitter` objects here are the homepage's: other routes replace them in
 * full through `pageMetadata` in `lib/seo.ts` - see the note there on
 * shallow merging. No canonical is set here for the same reason: it would
 * be inherited by every route that forgot to set its own.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Hafiz Nuts | Premium Dry Fruits Mixed with Honey",
    template: `%s | ${SITE_NAME}`,
  },
  applicationName: SITE_NAME,
  description:
    "Discover the finest quality dry fruits blended with pure honey from Hafiz Nuts. 100% natural, healthy, and premium packaging delivered all over Pakistan.",
  keywords: [
    "dry fruits",
    "honey",
    "healthy snacks",
    "Hafiz Nuts",
    "natural nuts",
    "cash on delivery Pakistan",
  ],
  openGraph: {
    title: "Hafiz Nuts | Premium Dry Fruits & Honey",
    description:
      "Shop 100% natural dry fruits mixed with honey. Premium quality delivered across Pakistan.",
    url: SITE_URL,
    siteName: SITE_NAME,
    images: [DEFAULT_OG_IMAGE],
    locale: "en_PK",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Hafiz Nuts | Premium Dry Fruits & Honey",
    description: "Shop 100% natural dry fruits mixed with honey.",
    images: [DEFAULT_OG_IMAGE.url],
  },
};

/* Tints the mobile browser chrome to the brand's walnut brown. */
export const viewport: Viewport = {
  themeColor: "#7A451F",
};

/* Pages pick up price and stock changes from the database within a minute. */
export const revalidate = 60;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const cartCatalog = await getCartCatalog();

  return (
    <html
      lang="en-PK"
      className={`${inter.variable} ${playfair.variable} ${caveat.variable} h-full`}
    >
      <head>
        <GoogleTagManager />
      </head>
      <body className="flex min-h-full flex-col">
        <GoogleTagManagerNoscript />
        {/*
          The cart context wraps the whole app so the header badge, the
          product/bundle buttons, and the drawer all share one source of
          truth. The footer lives here rather than in the page so it renders
          on every route, current and future.
        */}
        <CartProvider catalog={cartCatalog}>
          <VisitorPing />
          {/* Site-wide header, rendered once here so every route gets it. */}
          <Header />
          {children}
          <Footer />
          <CartDrawer />
        </CartProvider>
        {/* TikTok Pixel - disabled unless NEXT_PUBLIC_TIKTOK_PIXEL_ID is set. */}
        <TikTokPixel />
        {/* Meta Pixel - disabled unless NEXT_PUBLIC_META_PIXEL_ID is set. */}
        <MetaPixel />
      </body>
    </html>
  );
}
