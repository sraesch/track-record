import type { ReactElement } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { AboutPage } from './about/AboutPage'
import { AliasesPage } from './aliases/AliasesPage'
import { MetricsPage } from './metrics/MetricsPage'
import { AppLayout } from './layout/AppLayout'
import { aboutPath, helpPath, homePath, type NavItemId, navItems } from './navigation'
import { AttachmentPage } from './attachments/AttachmentPage'
import { BuiltinChartPage, ChartPage } from './charts/pages/ChartPage'
import { ChartsPage } from './charts/pages/ChartsPage'
import { EditChartPage, NewChartPage } from './charts/editor/ChartEditorPage'
import { newChartPath } from './charts/pages/paths'
import { DashboardPage } from './dashboards/DashboardPage'
import { DashboardsPage } from './dashboards/DashboardsPage'
import { CaseExecutionPage } from './runs/case/CaseExecutionPage'
import { DerivedMetricsPage } from './derived/DerivedMetricsPage'
import { HelpPage } from './help/HelpPage'
import { ErrorPage } from './pages/ErrorPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { RunDetailPage } from './runs/detail/RunDetailPage'
import { RunListPage } from './runs/RunListPage'
import { SuitesPage } from './suites/SuitesPage'
import { TokensPage } from './tokens/TokensPage'

// The page of each view in the side menu; views without one show a
// placeholder until they are built.
const pages: Partial<Record<NavItemId, ReactElement>> = {
  runs: <RunListPage />,
  // The built-in charts (FR-27) have pages of their own.
  compare: <BuiltinChartPage key="compare" name="compare" />,
  trends: <BuiltinChartPage key="trends" name="trends" />,
  series: <BuiltinChartPage key="series" name="series" />,
  charts: <ChartsPage />,
  dashboards: <DashboardsPage />,
  suites: <SuitesPage />,
  metrics: <MetricsPage />,
  aliases: <AliasesPage />,
  derivedMetrics: <DerivedMetricsPage />,
  tokens: <TokensPage />,
}

// All routes of the app. Every view has its own URL, and view state (filters,
// selections) lives in the URL's query string (FR-21).
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <Navigate to={homePath} replace /> },
      ...navItems.map(
        (item): RouteObject => ({
          path: item.path,
          element: pages[item.id] ?? <PlaceholderPage id={item.id} />,
        }),
      ),
      { path: '/runs/:runId', element: <RunDetailPage /> },
      {
        path: '/runs/:runId/cases/:caseExecutionId',
        element: <CaseExecutionPage />,
      },
      {
        path: '/runs/:runId/attachments/:attachmentId',
        element: <AttachmentPage />,
      },
      { path: newChartPath, element: <NewChartPage /> },
      { path: '/charts/:chartId', element: <ChartPage /> },
      { path: '/charts/:chartId/edit', element: <EditChartPage /> },
      { path: '/dashboards/:dashboardId', element: <DashboardPage /> },
      { path: aboutPath, element: <AboutPage /> },
      // Every page of the help has its own URL: /help/<path>#<section>.
      { path: `${helpPath}/*`, element: <HelpPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
