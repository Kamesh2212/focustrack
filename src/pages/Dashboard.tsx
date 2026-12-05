import { useEffect, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import { openPage } from "../lib/nav";
import { Button, Card, ErrorNote, PageHeader, cx } from "../components/ui";
import { CategoryDonut, DailyChart, HourlyChart } from "../components/charts";
import { AppList } from "../components/AppList";
import { SiteList } from "../components/SiteList";
import { GoalManager } from "../components/Goals";
import { QuickNote } from "../components/NotesPanel";
import { InsightList } from "../components/Insights";
import { DeviceBreakdown, DevicePicker, useDeviceFilter } from "../components/Devices";
import { isPhone, usePlatform } from "../lib/platform";
import { FocusBanner, LiveBanner } from "../components/dashboard/Banners";
import { Customizer } from "../components/dashboard/Customizer";
import { WIDGETS, parseLayout, type Layout, type WidgetId } from "../components/dashboard/layout";
import { FocusWidget, LimitsWidget, OverviewWidget, ProductivityWidget } from "../components/dashboard/widgets";

export default function Dashboard() {
  const [device, setDevice] = useDeviceFilter();
  // The live "Using …" strip is the Windows tracker's; phones import usage instead.
  const phone = isPhone(usePlatform());
  const { data: d, error } = useLoad(() => api.dashboard(device), [device], 5000);
  const focus = useLoad(() => api.focus(), [], 5000);
  const insights = useLoad(() => api.insights(), [], 300000);
  const limits = useLoad(() => api.limits(), [], 30000);
  const settings = useLoad(() => api.settings(), []);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [customizing, setCustomizing] = useState(false);

  useEffect(() => {
    if (settings.data && !layout) setLayout(parseLayout(settings.data.dashboardLayout));
  }, [settings.data, layout]);

  if (!d) return <ErrorNote error={error} />;

  const current = layout ?? parseLayout("");

  const updateLayout = (l: Layout) => {
    setLayout(l);
    api.setDashboardLayout(JSON.stringify(l)).catch(logged("Dashboard: save layout"));
  };

  const render = (id: WidgetId) => {
    switch (id) {
      case "overview":
        return <OverviewWidget d={d} />;
      case "devices":
        return <DeviceBreakdown devices={d.devices} uniqueSecs={d.devicesUniqueSecs} onPick={setDevice} title="Devices today" />;
      case "goals":
        return (
          <Card title="Today's goals">
            <GoalManager compact />
          </Card>
        );
      case "focus":
        return <FocusWidget focus={focus.data ?? null} />;
      case "week":
        return (
          <Card title="Last 7 days" action={<span className="text-xs text-slate-500">Avg {fmtDuration(d.weeklyAvgSecs)} / day</span>}>
            <DailyChart days={d.week} />
          </Card>
        );
      case "categories":
        return (
          <Card title="Categories">
            <CategoryDonut categories={d.categories} />
          </Card>
        );
      case "apps":
        return (
          <Card title="Most-used applications">
            <AppList apps={d.topApps} limit={6} />
          </Card>
        );
      case "websites":
        return (
          <Card title="Most-used websites" action={d.siteSecs > 0 && <span className="tabular text-xs text-slate-500">{fmtDuration(d.siteSecs)} on the web</span>}>
            <SiteList sites={d.topSites} limit={6} empty={phone ? "No websites yet. Websites are tracked on your computers with the browser extension." : "No websites yet. Install the browser extension (see Websites) to track them."} />
          </Card>
        );
      case "productivity":
        return <ProductivityWidget d={d} />;
      case "hourly":
        return (
          <Card title="Activity by hour">
            <HourlyChart hourly={d.hourly} height={150} />
          </Card>
        );
      case "limits":
        return <LimitsWidget limits={limits.data ?? []} />;
      case "notes":
        return (
          <Card title="Quick note" action={<Button onClick={() => openPage("notes")}>All notes</Button>}>
            <QuickNote />
          </Card>
        );
      case "insights":
        return (
          <Card title="Insights">
            <InsightList insights={insights.data ?? []} />
          </Card>
        );
    }
  };

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        actions={
          <>
            <DevicePicker devices={d.devices} value={device} onChange={setDevice} />
            <Button onClick={() => setCustomizing(!customizing)}>
              <LayoutGrid size={15} /> {customizing ? "Done" : "Customize"}
            </Button>
          </>
        }
      />
      <ErrorNote error={error} />
      {customizing && <Customizer layout={current} onChange={updateLayout} />}
      {focus.data?.active && <FocusBanner f={focus.data.active} />}
      {!phone && <LiveBanner live={d.live} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {current
          .filter((x) => x.visible)
          .map((x) => (
            <div key={x.id} className={cx(WIDGETS.find((w) => w.id === x.id)?.wide && "lg:col-span-2")}>
              {render(x.id)}
            </div>
          ))}
      </div>
    </>
  );
}
