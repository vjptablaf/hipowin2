function AuthSync({ queryClient }: { queryClient: QueryClient }) {
  const router = useRouter();

  useEffect(() => {
    const authClient = supabase?.auth;
    if (!authClient?.onAuthStateChange) return;

    const { data } = authClient.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") {
        return;
      }
      router.invalidate();
      if (event !== "SIGNED_OUT") {
        queryClient.invalidateQueries();
      }
    });

    return () => {
      data?.subscription?.unsubscribe?.();
    };
  }, [router, queryClient]);

  return null;
}
