"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { BellOff, BellRing, Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { removePushSubscriptionAction, savePushSubscriptionAction, testPushAction } from "@/server/actions/push";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Account settings: install the app and turn push notifications on/off for this device. */
export function DeviceSettings({ vapidKey }: { vapidKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const t = setTimeout(async () => {
      setInstalled(standalone);
      if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window)) return setState(ios && !standalone ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, [vapidKey]);

  const turnOn = () =>
    start(async () => {
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey!) });
      const r = await savePushSubscriptionAction(sub.toJSON());
      if (!r.ok) {
        await sub.unsubscribe();
        return void toast.error(r.error);
      }
      toast.success(r.message);
      setState("on");
    });

  const turnOff = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSubscriptionAction(sub.endpoint);
        await sub.unsubscribe();
      }
      toast.success("Notifications turned off for this device");
      setState("off");
    });

  const test = () =>
    start(async () => {
      const r = await testPushAction();
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2"><Smartphone className="size-4 text-primary" /> {installed ? "Installed on this device." : "Install Palengke on your home screen for faster access."}</p>
        {install && !installed && (
          <Button size="sm" variant="outline" onClick={async () => { await install.prompt(); if ((await install.userChoice).outcome === "accepted") setInstalled(true); setInstall(null); }}>
            <Download /> Install app
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2">
          {state === "on" ? <BellRing className="size-4 text-emerald-600" /> : <BellOff className="size-4 text-muted-foreground" />}
          {state === "loading" && "Checking notification support…"}
          {state === "on" && "Order, delivery and chat alerts are on for this device."}
          {state === "off" && "Get order, delivery and chat alerts even when Palengke is closed."}
          {state === "denied" && "Notifications are blocked for this site. Allow them in your browser's site settings, then reload."}
          {state === "unsupported" && "This browser doesn't support push notifications."}
          {state === "ios-install" && "On iPhone, first add Palengke to your Home Screen (Share → Add to Home Screen), then open it from there to turn on notifications."}
        </p>
        <div className="flex gap-2">
          {state === "off" && <Button size="sm" onClick={turnOn} disabled={pending}>Turn on</Button>}
          {state === "on" && <Button size="sm" variant="outline" onClick={test} disabled={pending}>Send test</Button>}
          {state === "on" && <Button size="sm" variant="ghost" onClick={turnOff} disabled={pending}>Turn off</Button>}
        </div>
      </div>
    </div>
  );
}
