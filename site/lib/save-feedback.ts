// A successful write must never be retried because refreshing its list failed.
export async function refreshAfterSave(refresh: () => Promise<unknown>, warn: (message: string) => void) {
 try { await refresh(); return true; }
 catch { warn('已保存，但列表刷新失败。请关闭面板后刷新列表，无需重复保存。'); return false; }
}
