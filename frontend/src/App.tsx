import { Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAdmin } from "./auth/RequireAdmin";
import { AppLayout } from "./components/AppLayout";
import { ToastProvider } from "./components/Toast";
import { AccountPage } from "./pages/AccountPage";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AdminCompaniesPage } from "./pages/admin/AdminCompaniesPage";
import { AdminCompanyPage } from "./pages/admin/AdminCompanyPage";
import { AdminNewCompanyPage } from "./pages/admin/AdminNewCompanyPage";
import { ExportCenterPage } from "./pages/admin/ExportCenterPage";
import { ImportCenterPage } from "./pages/admin/ImportCenterPage";
import { LoginPage } from "./pages/admin/LoginPage";
import { CompaniesPage } from "./pages/CompaniesPage";
import { CompanyPage } from "./pages/CompanyPage";
import { HelpPage } from "./pages/HelpPage";
import { IndustriesPage } from "./pages/IndustriesPage";
import { IndustryPage } from "./pages/IndustryPage";
import { LandingPage } from "./pages/LandingPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { ThemeProvider } from "./theme/ThemeContext";

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route element={<AppLayout />}>
              <Route path="dashboard" element={<RequireAdmin />}>
                <Route index element={<AdminDashboardPage />} />
              </Route>
              <Route path="onboarding" element={<RequireAdmin />}>
                <Route index element={<OnboardingPage />} />
              </Route>
              <Route path="account" element={<RequireAdmin />}>
                <Route index element={<AccountPage />} />
              </Route>
              <Route path="help" element={<HelpPage />} />
              <Route path="companies" element={<CompaniesPage />} />
              <Route path="companies/:companyId" element={<CompanyPage />} />
              <Route path="industries" element={<IndustriesPage />} />
              <Route path="industries/:industry" element={<IndustryPage />} />
              <Route path="admin/login" element={<LoginPage />} />
              <Route path="admin" element={<RequireAdmin />}>
                <Route index element={<Navigate to="/admin/companies" replace />} />
                <Route path="companies" element={<AdminCompaniesPage />} />
                <Route path="companies/new" element={<AdminNewCompanyPage />} />
                <Route path="companies/:companyId" element={<AdminCompanyPage />} />
                <Route path="imports" element={<ImportCenterPage />} />
                <Route path="exports" element={<ExportCenterPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
