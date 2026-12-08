import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FixIt 3D: Forensic Lab',
  description: 'Interactive 3D forensic lab for finding and fixing faults in systems.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
