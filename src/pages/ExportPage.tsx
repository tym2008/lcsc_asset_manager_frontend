import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiDownload, apiGet } from '../api/client';
import { useToast } from '../context/ToastContext';

interface ExportOverview {
  canViewCost: boolean;
  stats: { parts: number; stock: number };
  lowStockCount: number;
  stockLogCount: number;
  bomProjects: Array<{ id: number; name: string }>;
  canUseBom: boolean;
}

export const ExportPage: React.FC = () => {
  const { toast } = useToast();
  const [data, setData] = useState<ExportOverview | null>(null);

  useEffect(() => {
    apiGet<ExportOverview>('system.export_overview')
      .then(setData)
      .catch((e) => toast((e as Error).message, 'error'));
  }, [toast]);

  const download = (action: string, params: Record<string, unknown>, filename: string) => {
    apiDownload(action, { params, fallbackFilename: filename }).catch((e) => toast((e as Error).message, 'error'));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="stat-grid">
        <div className="stat-card"><span className="stat-label">元件种类</span><span className="stat-value" style={{ color: 'var(--accent)' }}>{data?.stats.parts ?? 0}</span></div>
        <div className="stat-card"><span className="stat-label">库存总量</span><span className="stat-value" style={{ color: 'var(--green)' }}>{data?.stats.stock ?? 0}</span></div>
        <div className="stat-card"><span className="stat-label">出入库流水</span><span className="stat-value" style={{ color: 'var(--purple)' }}>{data?.stockLogCount ?? 0}</span></div>
        <div className="stat-card"><span className="stat-label">低库存预警</span><span className="stat-value" style={{ color: 'var(--red)' }}>{data?.lowStockCount ?? 0}</span></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>📦 库存基础数据</div>
          <div style={{ fontSize: 12, color: 'var(--text2)' }}>导出当前库存列表，支持简易版（型号/数量/库位）和完整版全字段。</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
            <button className="btn btn-ghost" onClick={() => download('system.export_download', { type: 'csv_simple' }, 'inventory_simple.csv')}>
              <Download size={14} /> 简易版 CSV
            </button>
            {data?.canViewCost && (
              <button className="btn btn-primary" onClick={() => download('system.export_download', { type: 'csv' }, 'inventory_full.csv')}>
                <Download size={14} /> 完整版 CSV
              </button>
            )}
          </div>
        </div>

        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>⚠️ 库存预警补货清单</div>
          <div style={{ fontSize: 12, color: 'var(--text2)' }}>导出低于预警阈值的物料及建议采购补货数量。</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
            <button className="btn btn-warning" onClick={() => download('system.export_download', { type: 'replenish' }, 'replenish.csv')}>
              <Download size={14} /> 导出补货清单 CSV
            </button>
          </div>
        </div>

        {data?.canViewCost && (
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>📋 完整出入库流水</div>
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>包含变动数量、操作人、单价、小计及订单时间等全字段明细。</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
              <button className="btn btn-primary" onClick={() => download('system.export_download', { type: 'stock_full' }, 'stock_log.csv')}>
                <Download size={14} /> 导出完整流水 CSV
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
