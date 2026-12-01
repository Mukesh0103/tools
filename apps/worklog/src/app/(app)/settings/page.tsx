import type { Metadata } from "next";
import { SettingsForm } from "@/components/settings/settings-form";
import { requireUserId } from "@/lib/auth";
import { formatTimeZoneLabel, resolveTimeZone } from "@/lib/dates";
import { listIntegrationStatuses } from "@/lib/db/queries/integrations";
import { getUserWithSettings, listLinkedProviders } from "@/lib/db/queries/users";
import { aiSummariesAvailable } from "@/lib/integrations/summarize";

export const metadata: Metadata = { title: "Settings" };

const PROVIDER_NAMES: Record<string, string> = { github: "GitHub", google: "Google" };

function timeZoneOptions(current: string) {
  const zones = new Set<string>(Intl.supportedValuesOf("timeZone"));
  zones.add("UTC");
  zones.add(current);
  const now = new Date();
  return [...zones].sort().map((tz) => ({ value: tz, label: formatTimeZoneLabel(tz, now) }));
}

export default async function SettingsPage() {
  const userId = await requireUserId();
  const [user, providers, integrations] = await Promise.all([
    getUserWithSettings(userId),
    listLinkedProviders(userId),
    listIntegrationStatuses(userId),
  ]);
  if (!user) return null;
  const tz = resolveTimeZone(user.timezone);
  const name = user.name || user.email?.split("@")[0] || "You";
  const method = providers.map((p) => PROVIDER_NAMES[p] ?? p).join(" and ") || "email link";

  return (
    <SettingsForm
      account={{ name, email: user.email ?? "", initial: name.charAt(0).toUpperCase(), method }}
      timeZones={timeZoneOptions(tz)}
      defaults={{
        timezone: tz,
        reminderEnabled: user.settings.reminderEnabled,
        reminderTime: user.settings.reminderTime.slice(0, 5),
        standupFormat: user.settings.standupFormat,
        aiSummaries: user.settings.aiSummaries,
        autoStandupEnabled: user.settings.autoStandupEnabled,
        autoStandupTime: user.settings.autoStandupTime.slice(0, 5),
      }}
      // The webhook itself never leaves the server; the page only learns whether one is set.
      slack={{
        connected: Boolean(user.settings.slackWebhook),
        lastError: user.settings.slackLastError,
      }}
      integrations={integrations}
      aiAvailable={aiSummariesAvailable()}
    />
  );
}
