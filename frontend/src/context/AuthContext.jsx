import { createContext, useContext, useEffect, useState } from "react";
import { api, TOKEN_KEY } from "@/lib/api";

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setUser(false);
      return;
    }
    api.get("/auth/me").then((r) => setUser(r.data)).catch(() => setUser(false));
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      /* token may already be invalid */
    }
    localStorage.removeItem(TOKEN_KEY);
    setUser(false);
  };

  const isManager = !!user && ["admin", "pemilik"].includes(user.role);
  return <AuthCtx.Provider value={{ user, login, logout, isManager }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
