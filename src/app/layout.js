import "./tailwind.css";

export const metadata = {
  title: "Tic-Tac-Toe",
  description: "A little strategy, a little luck. Play Tic-Tac-Toe with a friend.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}