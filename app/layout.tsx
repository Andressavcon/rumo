import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
	title: "Rumo.",
	description:
		"Qual o rumo? Roteiro de viagem: linha do tempo por dia, passagens e gastos.",
	appleWebApp: {
		capable: true,
		title: "Rumo",
		statusBarStyle: "black-translucent",
	},
	icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	maximumScale: 1,
	viewportFit: "cover",
	themeColor: "#0a0a0b",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="pt-BR">
			<body suppressHydrationWarning>{children}</body>
		</html>
	);
}
