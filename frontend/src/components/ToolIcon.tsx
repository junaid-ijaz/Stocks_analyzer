import type { ToolIcon as Name } from "@/lib/tools";

const PATHS: Record<Name, string> = {
  // Rising bars: income that grows.
  income: "M4 20h16M7 16v-3M11 16V9M15 16v-5M19 16V5",
  // A calculator: zakat.
  zakat: "M5 4h14v16H5zM8 8h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2M16 16h0",
  // A payslip with a percent sign: salary tax.
  tax: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 9.5h0M14.5 14.5h0M15 9l-6 6",
  // A building with columns: a brokerage.
  broker: "M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18",
  // A pie chart: portfolio.
  portfolio: "M12 3a9 9 0 1 0 9 9h-9zM15 3.5A8.5 8.5 0 0 1 20.5 9H15z",
};

export default function ToolIcon({ name, className = "h-5 w-5" }: { name: Name; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
