import { useCallback, useEffect, useState } from 'react';

// Build-time variable: Vite replaces import.meta.env.VITE_API_BASE_URL with the
// value from the env file for the current mode when the bundle is built.
// In production the API is served same-origin under /api.
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

export default function App() {
  const [items, setItems] = useState([]);
  const [totalStock, setTotalStock] = useState(0);
  const [totalValue, setTotalValue] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/items`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setItems(data.items);
      setTotalStock(data.totalStock);
      setTotalValue(data.totalValue);
      setError('');
    } catch (e) {
      setError(`无法加载库存数据：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function adjust(id, delta) {
    try {
      const res = await fetch(`${API_BASE}/items/${id}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await load();
    } catch (e) {
      setError(`调整库存失败：${e.message}`);
    }
  }

  return (
    <main className="page">
      <h1>仓库库存看板</h1>
      <p className="summary">
        商品种类 {items.length} · 库存总件数 {totalStock} · 库存总价值 ¥{totalValue.toFixed(2)}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {loading ? (
        <p>加载中…</p>
      ) : (
        <table>
          <thead>
            <tr><th>SKU</th><th>名称</th><th>单价（¥）</th><th>库存</th><th>操作</th></tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>{item.sku}</td>
                <td>{item.name}</td>
                <td>{item.price.toFixed(2)}</td>
                <td>{item.stock}</td>
                <td>
                  <button onClick={() => adjust(item.id, 1)}>入库 +1</button>
                  <button onClick={() => adjust(item.id, -1)} disabled={item.stock === 0}>出库 -1</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
