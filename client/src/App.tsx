import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth, RequirePermission } from './components/RequireAuth';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ClientsPage } from './pages/ClientsPage';
import { ClientDetailsPage } from './pages/ClientDetailsPage';
import { EnquiriesPage } from './pages/EnquiriesPage';
import { EnquiryDetailsPage } from './pages/EnquiryDetailsPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { FollowUpDetailsPage } from './pages/FollowUpDetailsPage';
import { CommunicationsPage } from './pages/CommunicationsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailsPage } from './pages/ProjectDetailsPage';
import { TasksPage } from './pages/TasksPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { UsersPage } from './pages/UsersPage';
import { ProfilePage } from './pages/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { Spinner } from './components/ui/Spinner';

// Phase 6 pages are split into their own chunks so the charts library loads only
// when the analytics page is opened.
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })),
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((module) => ({ default: module.ReportsPage })),
);

function PageFallback() {
  return (
    <div className="flex items-center justify-center gap-2.5 rounded-lg border border-line bg-surface px-6 py-16 text-sm text-muted" role="status">
      <Spinner className="h-4 w-4 text-brand" />
      Loading page…
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<RequireAuth />}>
            <Route path="/" element={<AppShell />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route
                path="analytics"
                element={
                  <RequirePermission permission="analytics:read">
                    <Suspense fallback={<PageFallback />}>
                      <AnalyticsPage />
                    </Suspense>
                  </RequirePermission>
                }
              />
              <Route
                path="reports"
                element={
                  <RequirePermission permission="reports:export">
                    <Suspense fallback={<PageFallback />}>
                      <ReportsPage />
                    </Suspense>
                  </RequirePermission>
                }
              />
              <Route
                path="clients"
                element={
                  <RequirePermission permission="clients:read">
                    <ClientsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="clients/:id"
                element={
                  <RequirePermission permission="clients:read">
                    <ClientDetailsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="enquiries"
                element={
                  <RequirePermission permission="enquiries:read">
                    <EnquiriesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="enquiries/:id"
                element={
                  <RequirePermission permission="enquiries:read">
                    <EnquiryDetailsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="follow-ups"
                element={
                  <RequirePermission permission="follow-ups:read">
                    <FollowUpsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="follow-ups/:id"
                element={
                  <RequirePermission permission="follow-ups:read">
                    <FollowUpDetailsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="communications"
                element={
                  <RequirePermission permission="communications:read">
                    <CommunicationsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="projects"
                element={
                  <RequirePermission permission="projects:read">
                    <ProjectsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="projects/:id"
                element={
                  <RequirePermission permission="projects:read">
                    <ProjectDetailsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="tasks"
                element={
                  <RequirePermission permission="projects:read">
                    <TasksPage />
                  </RequirePermission>
                }
              />
              <Route
                path="documents"
                element={
                  <RequirePermission permission="documents:read">
                    <DocumentsPage />
                  </RequirePermission>
                }
              />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route
                path="users"
                element={
                  <RequirePermission permission="users:read">
                    <UsersPage />
                  </RequirePermission>
                }
              />
              <Route path="profile" element={<ProfilePage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
