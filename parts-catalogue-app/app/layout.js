import "./globals.css";

export const metadata = {
  title: "Industrial Parts Catalogue",
  description: "Search industrial parts by application, compare specifications and request a quote.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
