import { getMe } from "@/lib/session";
import PriceAlertButton from "./PriceAlertButton";

/** The price alert button for one product, knowing who's signed in. Render inside <Suspense>: it reads the cookie. */
export default async function ProductAlert(props: { brand: string; handle: string; title: string; price: number }) {
  const me = await getMe();
  const current = me?.price_alerts.find((a) => a.brand === props.brand && a.handle === props.handle)?.target ?? null;
  return <PriceAlertButton {...props} signedIn={me != null} current={current} />;
}
