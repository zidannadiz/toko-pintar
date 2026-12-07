import "@/App.css";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import Layout from "@/components/Layout";
import { Loading } from "@/components/common";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Kasir from "@/pages/Kasir";
import Transactions from "@/pages/Transactions";
import Products from "@/pages/Products";
import Inventory from "@/pages/Inventory";
import Contacts from "@/pages/Contacts";
import Purchases from "@/pages/Purchases";
import Expenses from "@/pages/Expenses";
import Cash from "@/pages/Cash";
import Reports from "@/pages/Reports";
import Users from "@/pages/Users";
import SettingsPage from "@/pages/Settings";

function Protected() {
  const { user } = useAuth();
  if (user === null) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}

function ManagerOnly({ children }) {
  const { isManager } = useAuth();
  return isManager ? children : <Navigate to="/kasir" replace />;
}

function Home() {
  const { isManager } = useAuth();
  return <Navigate to={isManager ? "/dashboard" : "/kasir"} replace />;
}

const M = (el) => <ManagerOnly>{el}</ManagerOnly>;

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Protected />}>
            <Route path="/" element={<Home />} />
            <Route path="/dashboard" element={M(<Dashboard />)} />
            <Route path="/kasir" element={<Kasir />} />
            <Route path="/transaksi" element={<Transactions />} />
            <Route path="/produk" element={M(<Products />)} />
            <Route path="/stok" element={M(<Inventory />)} />
            <Route path="/pelanggan" element={<Contacts />} />
            <Route path="/pembelian" element={M(<Purchases />)} />
            <Route path="/pengeluaran" element={M(<Expenses />)} />
            <Route path="/kas" element={<Cash />} />
            <Route path="/laporan" element={M(<Reports />)} />
            <Route path="/pengguna" element={M(<Users />)} />
            <Route path="/pengaturan" element={M(<SettingsPage />)} />
            <Route path="*" element={<Home />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster richColors position="top-right" />
    </AuthProvider>
  );
}
