import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { apiGet } from '../api/client';
import { useToast } from '../context/ToastContext';

interface PrintPart {
  id: number;
  internal_id: number;
  part_code: string;
  model: string;
  product_name: string;
  package: string;
  brand: string;
  product_type: string;
  platform_part_no: string;
  customer_part_no: string;
  stock: number;
  damaged: number;
  location: string;
  pname: string;
  pcode: string;
}

const QrCanvas: React.FC<{ value: string; size?: number }> = ({ value, size = 76 }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      QRCode.toCanvas(ref.current, value, { width: size, margin: 1 }).catch(() => {});
    }
  }, [value, size]);
  return <canvas ref={ref} />;
};

export const PrintPage: React.FC = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const idsParam = searchParams.get('ids') || '';
  const [parts, setParts] = useState<PrintPart[]>([]);
  const [labelType, setLabelType] = useState<'in' | 'out'>((searchParams.get('label_type') as 'in' | 'out') || 'in');
  const [qty, setQty] = useState(searchParams.get('qty') || '1');
  const [remark, setRemark] = useState(searchParams.get('remark') || '');
  const [qrContent, setQrContent] = useState('internal_id');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!idsParam) {
      setLoading(false);
      return;
    }
    apiGet<{ parts: PrintPart[]; label_qr_content: string }>('system.print_data', { ids: idsParam })
      .then((res) => {
        setParts(res.parts || []);
        setQrContent(res.label_qr_content || 'internal_id');
      })
      .catch((e) => toast((e as Error).message, 'error'))
      .finally(() => setLoading(false));
  }, [idsParam, toast]);

  const color = labelType === 'out' ? '#ef4444' : '#22c55e';
  const typeLabel = labelType === 'out' ? '出库标签' : '入库标签';

  return (
    <div>
      <div className="card card-pad no-print" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <button className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={15} /> 立即打印 ({parts.length})
        </button>
        <select className="select select-sm" style={{ width: 110 }} value={labelType} onChange={(e) => setLabelType(e.target.value as 'in' | 'out')}>
          <option value="in">入库标签</option>
          <option value="out">出库标签</option>
        </select>
        <input className="input input-sm" style={{ width: 90 }} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="数量" />
        <input className="input input-sm" style={{ width: 180 }} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="标签备注..." />
        <button className="btn btn-ghost btn-sm" onClick={() => navigate(-1)}>返回</button>
      </div>

      {loading ? (
        <p>正在加载打印数据...</p>
      ) : parts.length === 0 ? (
        <div className="card card-pad">未选中任何可打印的物料</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {parts.map((p) => {
            const safeModel = (p.model || '').replace(/[,{}:]/g, ' ').trim();
            const safePcode = (p.pcode || '').replace(/[,{}:]/g, ' ').trim();
            const labelQty = qty === 'all' ? Math.max(1, p.stock) : Math.max(1, Number(qty) || 1);
            const qrVal = `{id:${p.internal_id},pid:${safePcode},model:${safeModel},qty:${labelQty},type:${labelType}}`;
            const partNo = p.platform_part_no || p.customer_part_no || '';
            const displayNo = qrContent === 'model' ? p.model : qrContent === 'platform_part_no' ? partNo : p.part_code;

            return (
              <div
                key={p.id}
                style={{
                  background: '#fff',
                  color: '#111827',
                  border: '1px solid #d1d5db',
                  borderRadius: 6,
                  padding: 12,
                  breakInside: 'avoid',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{p.model}</span>
                  <span style={{ color, border: `1px solid ${color}`, padding: '1px 6px', borderRadius: 4, fontSize: 10, fontWeight: 600 }}>
                    {typeLabel}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <QrCanvas value={qrVal} size={76} />
                  <div style={{ fontSize: 11, lineHeight: 1.5 }}>
                    <div className="mono" style={{ fontWeight: 700, fontSize: 12 }}>{displayNo}</div>
                    {partNo && <div>编号: {partNo}</div>}
                    <div>库存: {p.stock} · 标签数: <strong style={{ color }}>{labelQty}</strong></div>
                    {p.package && <div>封装: {p.package}</div>}
                  </div>
                </div>
                {remark && <div style={{ fontSize: 10, color: '#4b5563', borderTop: '1px dashed #d1d5db', marginTop: 6, paddingTop: 4 }}>备注：{remark}</div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#6b7280', marginTop: 6 }}>
                  <span>{p.pname}</span>
                  {p.location && <span>📍 {p.location}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
