import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { WorkspaceProvider } from './workspace/WorkspaceContext';
import { ThemeProvider } from './theme/ThemeContext';
import { ToastProvider } from './components/ToastContext';
import { AppShell, ProtectedRoute } from './components/Layouts';
import {
  DashboardPage,
  DocumentsPage,
  UploadPage,
  DocumentDetailPage,
  VersionDetailPage,
  KeysPage,
  ProfilePage,
  SessionsPage,
} from './pages/WorkspacePages';
import { OrganisationDetailPage, OrganisationsPage } from './pages/OrganisationPages';
import { SignatureRequestsPage } from './pages/CosignPages';
import { LandingPage, LoginPage, RegisterPage, VerifyLookupPage, ProofPage } from './pages/PublicPages';
import { ContactPage, PrivacyPolicyPage, SecurityInfoPage, TermsPage } from './pages/LegalPages';
import { VerifyPage, VerifyResultsPage } from './pages/VerificationPages';
import { NotFoundPage } from './pages/NotFoundPage';

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify" element={<VerifyLookupPage />} />
            <Route path="/verify/:documentId/:versionId" element={<VerifyPage />} />
            <Route path="/verify/:documentId/:versionId/results" element={<VerifyResultsPage />} />
            <Route path="/proof/:documentId/:versionId" element={<ProofPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/security" element={<SecurityInfoPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/app" element={<ProtectedRoute><WorkspaceProvider><AppShell /></WorkspaceProvider></ProtectedRoute>}>
              <Route index element={<DashboardPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="documents/new" element={<UploadPage />} />
              <Route path="documents/:documentId" element={<DocumentDetailPage />} />
              <Route path="documents/:documentId/versions/:versionId" element={<VersionDetailPage />} />
              <Route path="requests" element={<SignatureRequestsPage />} />
              <Route path="organisations" element={<OrganisationsPage />} />
              <Route path="organisations/:orgId" element={<OrganisationDetailPage />} />
              <Route path="settings/keys" element={<KeysPage />} />
              <Route path="settings/profile" element={<ProfilePage />} />
              <Route path="settings/security" element={<Navigate to="/app/settings/profile#security" replace />} />
              <Route path="settings/sessions" element={<SessionsPage />} />
            </Route>
            <Route path="/dashboard" element={<Navigate to="/app" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
