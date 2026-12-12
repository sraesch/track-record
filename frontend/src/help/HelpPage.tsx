import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '../pages/ErrorBoundary'
import { Alert, Button, ProgressBar } from '../ui'

// The pages, their search index and the Markdown renderer are large; they
// load when the help is first opened (ADR 0025).
const HelpView = lazy(() => import('./HelpView').then((module) => ({ default: module.HelpView })))

/** The in-app help under /help (ADR 0025). */
export function HelpPage() {
  const { t } = useTranslation()
  return (
    <ErrorBoundary
      fallback={() => (
        <Alert
          tone="error"
          action={
            <Button variant="ghost" size="sm" onClick={() => window.location.reload()}>
              {t('help.reload')}
            </Button>
          }
        >
          {t('help.loadFailed')}
        </Alert>
      )}
    >
      <Suspense fallback={<ProgressBar />}>
        <HelpView />
      </Suspense>
    </ErrorBoundary>
  )
}
