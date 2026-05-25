import { createContext, useContext, useEffect, useState, useRef } from "react";
import { supabase } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  // Counter untuk mencegah race condition: hanya auth event TERAKHIR
  // yang boleh mengupdate profile state
  const authVersionRef = useRef(0);

  async function fetchProfile(uid) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", uid)
      .single();
    return data;
  }

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setUser(session?.user ?? null);
        if (session?.user) {
          fetchProfile(session.user.id)
            .then((p) => {
              setProfile(p);
              setLoading(false);
            })
            .catch(() => setLoading(false));
        } else setLoading(false);
      })
      .catch(() => setLoading(false));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, session) => {
      // Increment versi setiap kali ada perubahan auth
      const v = ++authVersionRef.current;
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id)
          .then((p) => {
            // Hanya update state jika ini masih auth event terbaru
            // (mencegah hasil signUp user baru menimpa sesi admin yang sudah di-restore)
            if (v === authVersionRef.current) {
              setProfile(p);
              setLoading(false);
            }
          })
          .catch(() => {
            if (v === authVersionRef.current) setLoading(false);
          });
      } else {
        setProfile(null);
        setLoading(false);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function signUp(email, password, name) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });
    if (error) throw error;
    if (data.user) {
      await supabase.from("profiles").update({ name }).eq("id", data.user.id);
    }
    return data;
  }

  const signIn = async (identifier, password) => {
    let emailToLogin = identifier;

    // Jika input bukan email (berarti nama lengkap), query dulu ke database
    console.log(emailToLogin);
    if (!identifier.includes("@")) {
      const { data, error } = await supabase
        .from("profiles")
        .select("email")
        .ilike("name", identifier) // ilike agar case-insensitive
        .single();

      if (error || !data) {
        throw new Error("Nama pengguna tidak ditemukan");
      }
      emailToLogin = data.email;
    }

    // Tembak ke Supabase Auth
    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailToLogin,
      password: password,
    });

    console.log(data, error);

    if (error) throw error;
    return data;
  };

  async function signOut() {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  }

  async function refreshProfile() {
    if (user) {
      const p = await fetchProfile(user.id);
      setProfile(p);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signUp,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
