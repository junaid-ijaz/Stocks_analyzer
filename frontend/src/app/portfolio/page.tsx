import type { Metadata } from "next";
import Portfolio from "@/components/Portfolio";

export const metadata: Metadata = {
  title: "PSX portfolio check-up",
  description: "Add the Pakistan Stock Exchange shares you own and get a plain-language check-up: how spread out you are, what looks under- or overvalued, and the news that matters to you.",
  alternates: { canonical: "/portfolio" },
};

export default function PortfolioPage() {
  return <Portfolio />;
}
