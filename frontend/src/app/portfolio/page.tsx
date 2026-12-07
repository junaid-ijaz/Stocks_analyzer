import type { Metadata } from "next";
import Portfolio from "@/components/Portfolio";

export const metadata: Metadata = { title: "Portfolio check-up" };

export default function PortfolioPage() {
  return <Portfolio />;
}
