import { adminOrRedirect } from "@/server/adminPage";
import { AdminCards } from "@/components/AdminCards";

export const dynamic = "force-dynamic";

export default async function Page() {
  await adminOrRedirect();
  return (
    <>
      <div>
        <h1 style={{ fontSize: 28 }}>Virtual cards</h1>
        <p className="muted">Dollar cards your customers create and fund from their wallet, issued through the card company you pick below. Set your rate and fees here. Switch the service on or off in Services: order &amp; on/off.</p>
      </div>
      <AdminCards />
    </>
  );
}
