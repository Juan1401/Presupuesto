import type { LocalMovementItem, Movimiento, OfflineOperation } from '../types/budget';

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportBackupCSV(params: {
  localHistory: LocalMovementItem[];
  queue: OfflineOperation[];
  cachedMovements?: Movimiento[];
}): void {
  const headers = [
    'Origen',
    'TipoRegistro',
    'Fecha',
    'Quincena',
    'Medio',
    'Concepto',
    'ValorCOP',
    'Categoria',
    'Cuotas',
    'Estado',
    'EstadoSync',
    'Detalle',
  ];

  const rows: string[][] = [headers];

  // 1. Cola offline pendiente
  for (const op of params.queue) {
    if (op.type === 'add') {
      const p = op.payload;
      rows.push([
        'ColaOffline',
        'Gasto',
        p.fecha,
        p.quincena,
        p.medio,
        p.concepto,
        String(p.valor),
        p.categoria,
        p.totalCuotas > 1 ? `1/${p.totalCuotas}` : '1/1',
        p.estado,
        'En cola',
        p.programarFuturas && p.totalCuotas > 1 ? `Programar ${p.totalCuotas} cuotas` : '',
      ]);
    } else {
      const p = op.payload;
      rows.push([
        'ColaOffline',
        'Ingreso',
        `${p.anio}-${p.mes}`,
        p.campo,
        'INGRESO',
        `Ingreso ${p.mes} ${p.anio}`,
        String(p.valor),
        'Ingresos',
        '',
        p.modo,
        'En cola',
        `${p.campo} (${p.modo})`,
      ]);
    }
  }

  // 2. Historial local reciente del dispositivo
  for (const item of params.localHistory) {
    rows.push([
      'HistorialDispositivo',
      item.kind === 'gasto' ? 'Gasto' : 'Ingreso',
      item.fecha,
      item.quincena ?? '',
      item.medio ?? '',
      item.concepto,
      String(item.valor),
      item.categoria ?? '',
      item.cuotas ?? '',
      item.estado ?? '',
      item.estadoSync === 'synced' ? 'En Sheets' : 'En cola',
      item.detalle,
    ]);
  }

  // 3. Movimientos en caché del último resumen consultado
  if (params.cachedMovements && params.cachedMovements.length > 0) {
    for (const m of params.cachedMovements) {
      rows.push([
        'ResumenCacheSheets',
        'Gasto',
        m.fecha,
        m.quincena,
        m.medio,
        m.concepto,
        String(m.valor),
        m.categoria,
        m.cuotas,
        m.estado,
        'En Sheets',
        m.tipo,
      ]);
    }
  }

  const csvBody = rows
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');

  // UTF-8 BOM para que Excel / Google Sheets abran tildes y ñ correctamente
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `respaldo-presupuesto-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
