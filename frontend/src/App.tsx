import { Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAdmin } from "./auth/RequireAdmin";
import { AppLayout } from "./components/AppLayout";
import { ToastProvider } from "./components/Toast";
import { AdminCompaniesPage } from "./pages/admin/AdminCompaniesPage";
import { AdminCompanyPage } from "./pages/admin/AdminCompanyPage";
import { AdminNewCompanyPage } from "./pages/admin/AdminNewCompanyPage";
import { LoginPage } from "./pages/admin/LoginPage";
import { CompaniesPage } from "./pages/CompaniesPage";
import { CompanyPage } from "./pages/CompanyPage";
import { IndustriesPage } from "./pages/IndustriesPage";
import { IndustryPage } from "./pages/IndustryPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/companies" replace />} />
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
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
