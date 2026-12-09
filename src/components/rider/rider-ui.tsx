"use client";

import { useEffect, useState } from "react";
import { Check, MapPin, Navigation, PackageCheck, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionButton, useRun } from "@/components/common/client";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { MediaUploader } from "@/components/common/uploader";
import { completeDeliveryAction, respondOfferAction, riderStatusAction, setOnlineAction } from "@/server/actions/rider";

/** Best-effort device location; resolves undefined if denied/unavailable within 6s. */
function here(): Promise<{ lat: number; lng: number } | undefined> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => resolve(undefined), { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 });
  });
}

export function OnlineToggle({ online }: { online: boolean }) {
  const { run, pending } = useRun();
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      <Switch checked={online} disabled={pending} onCheckedChange={async (c) => { const at = c ? await here() : undefined; run(() => setOnlineAction(!!c, at)); }} aria-label="Online" />
      {online ? <span className="text-success">Online</span> : <span className="text-muted-foreground">Offline</span>}
    </label>
  );
}

export function OfferActions({ id }: { id: string }) {
  return (
    <div className="flex gap-2">
      <ActionButton className="flex-1" action={() => respondOfferAction(id, true)}><Check /> Accept</ActionButton>
      <ActionButton variant="outline" action={() => respondOfferAction(id, false)} confirm={{ title: "Decline this delivery?", description: "It will be offered to other riders.", confirmLabel: "Decline" }}><X /> Decline</ActionButton>
    </div>
  );
}

const NEXT: Record<string, { status: "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY"; label: string; icon: React.ComponentType }[]> = {
  AWAITING_PICKUP: [{ status: "PICKED_UP", label: "Picked up from seller", icon: PackageCheck }],
  FAILED: [{ status: "PICKED_UP", label: "Picked up for re-attempt", icon: PackageCheck }],
  PICKED_UP: [{ status: "OUT_FOR_DELIVERY", label: "Out for delivery", icon: Truck }, { status: "IN_TRANSIT", label: "In transit (hub/long haul)", icon: Navigation }],
  IN_TRANSIT: [{ status: "OUT_FOR_DELIVERY", label: "Out for delivery", icon: Truck }],
};

export function StatusButtons({ id, shipmentStatus }: { id: string; shipmentStatus: string }) {
  const { run, pending } = useRun();
  const go = async (status: "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY") => { const at = await here(); run(() => riderStatusAction(id, status, at ?? {})); };
  const steps = NEXT[shipmentStatus] ?? [];
  const canFail = ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(shipmentStatus);
  if (!steps.length && !canFail) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {steps.map((s, i) => <Button key={s.status} variant={i === 0 ? "default" : "outline"} disabled={pending} onClick={() => go(s.status)}><s.icon /> {s.label}</Button>)}
      {canFail && <FailedDialog id={id} />}
    </div>
  );
}

function FailedDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { run, pending } = useRun();
  const reasons = ["Recipient not available", "Wrong / incomplete address", "Recipient refused the parcel", "Unable to reach by phone"];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="text-destructive" />}>Failed attempt</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Report failed delivery</DialogTitle></DialogHeader>
        <div className="flex flex-wrap gap-2">{reasons.map((r) => <Button key={r} size="sm" variant={note === r ? "default" : "outline"} onClick={() => setNote(r)}>{r}</Button>)}</div>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="What happened?" aria-label="Reason" />
        <Button variant="destructive" disabled={pending || note.trim().length < 3} onClick={async () => { const at = await here(); run(() => riderStatusAction(id, "FAILED", { note: note.trim(), ...at }), { onSuccess: () => setOpen(false) }); }}>Report failed attempt</Button>
      </DialogContent>
    </Dialog>
  );
}

export function ProofOfDeliveryForm({ assignmentId, recipient }: { assignmentId: string; recipient: string }) {
  const [pos, setPos] = useState<{ lat: number; lng: number }>();
  useEffect(() => { void here().then(setPos); }, []);
  return (
    <ActionForm action={completeDeliveryAction} className="grid gap-3">
      {(s) => (
        <>
          <input type="hidden" name="assignmentId" value={assignmentId} />
          {pos && <><input type="hidden" name="lat" value={pos.lat} /><input type="hidden" name="lng" value={pos.lng} /></>}
          <Field label="Photo of parcel at drop-off" name="photo" errors={fieldErrors(s)} required><MediaUploader name="photo" folder="pod" max={1} label="Take photo" /></Field>
          <Field label="Received by" name="recipientName" errors={fieldErrors(s)} required><Input id="recipientName" name="recipientName" defaultValue={recipient} maxLength={80} /></Field>
          <Field label="Notes" name="notes" errors={fieldErrors(s)}><Input id="notes" name="notes" maxLength={300} placeholder="Left with guard, COD collected…" /></Field>
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" /> {pos ? "Your location will be attached." : "Location unavailable — allow location access to attach it."}</p>
          <SubmitButton pendingText="Completing…">Complete delivery</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
