import AdminTabs from "./tabs";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-8">
      <AdminTabs />
      {children}
    </div>
  );
}
