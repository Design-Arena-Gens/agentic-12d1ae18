export const metadata = {
  title: "Image Analyzer",
  description: "Analyze images: OCR, objects, EXIF, colors"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        {children}
      </body>
    </html>
  );
}
