/**
 * Backend JSON para PWA de Presupuesto Personal Multi-Año (Google Sheets + Apps Script)
 *
 * INSTRUCCIONES DE DESPLIEGUE:
 * 1. Abre tu libro de Google Sheets -> Extensiones -> Apps Script.
 * 2. Pega todo este archivo en Código.gs (reemplazando el contenido anterior).
 * 3. Cambia API_TOKEN por un PIN secreto personal (ej. "Presupuesto2027#Juan").
 * 4. Clic en "Implementar" -> "Nueva implementación" (o "Administrar implementaciones" ->
 *    Editar -> "Nueva versión" si ya lo habías implementado antes):
 *    - Tipo: "Aplicación web"
 *    - Ejecutar como: "Yo"
 *    - Quién tiene acceso: "Cualquier usuario"
 * 5. Copia la URL terminada en /exec y configúrala junto con tu PIN en la pestaña Ajustes de la PWA.
 *
 * IMPORTANTE:
 * - Este archivo NO debe incluirse en el bundle público de Vite ni contener tu PIN real en Git.
 * - En Registro_Gastos las columnas B (Año) y C (Mes) contienen fórmulas ARRAYFORMULA en B2 y C2:
 *   este script NUNCA escribe en B ni en C.
 * - La pestaña Registro_Ingresos se crea automáticamente al registrar el primer ingreso detallado
 *   y sincroniza los totales mensuales hacia la pestaña Ingresos (respetando Dashboard Anual y Control Mensual).
 */

var API_TOKEN = "REEMPLAZAR-CON-TU-PIN";

var SHEET_GASTOS = "Registro_Gastos";
var SHEET_INGRESOS = "Ingresos";
var SHEET_REGISTRO_INGRESOS = "Registro_Ingresos";
var SHEET_CONFIG = "Configuración";

var MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre"
];

var QUINCENAS = ["1ra Quincena", "2da Quincena"];

var MEDIOS_PAGO = [
  "PLATINUM BBVA",
  "NU CRÉDITO",
  "EFECTIVO / DÉBITO",
  "OTRO"
];

var CATEGORIAS = [
  "Suscripciones y Streaming",
  "Servicios y Telecom",
  "Salud y Gym",
  "Bancos / Cuotas de Manejo",
  "Hogar y Familia",
  "Mercado y Alimentación",
  "Restaurantes y Antojos",
  "Transporte y Moto",
  "Mascotas",
  "Ropa y Compras Personales",
  "Regalos y Salidas",
  "Otros / Imprevistos"
];

var TIPOS = ["Fijo", "Variable", "Cuota (Diferido)"];

var ESTADOS = ["Pendiente", "Cobrado (Por Pagar)", "Pagado"];

var RUBROS_INGRESO = ["1ra Quincena", "2da Quincena", "Otros Ingresos"];

var CATEGORIAS_INGRESO = [
  "Salario / Nómina",
  "Netflix",
  "Disney Plus",
  "Spotify",
  "HBO Max",
  "Otra Plataforma",
  "Freelance / Extra",
  "Reembolso",
  "Otros"
];

var CUENTAS_INGRESO = [
  "Nequi",
  "Cuenta Nu (Disponible)",
  "Cajita de Ahorro Nu",
  "Bancolombia Ahorros (Disponible)",
  "Bolsillo Bancolombia",
  "Efectivo",
  "Sin asignar"
];

var CUENTAS_AHORRO = [
  "Cajita de Ahorro Nu",
  "Bolsillo Bancolombia"
];

var DISPONIBILIDADES_INGRESO = [
  "Disponible para gastar",
  "Apartado para Tarjeta",
  "Ahorro / Cajita / Bolsillo"
];

/* ============================================================================
 * ENTRYPOINTS HTTP (doGet / doPost)
 * ========================================================================== */

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    if (!isValidToken_(params.token)) {
      return jsonResponse_({ ok: false, error: "Token inválido o ausente." });
    }

    var action = normalizeText_(params.action);
    if (action === "ping") {
      return jsonResponse_(handlePing_());
    }
    if (action === "summary") {
      return jsonResponse_(handleSummary_(params.anio, params.mes));
    }

    return jsonResponse_({
      ok: false,
      error: "Acción GET no soportada: " + (action || "(vacía)")
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "";
    if (!rawBody) {
      return jsonResponse_({ ok: false, error: "Cuerpo de petición vacío." });
    }

    var body;
    try {
      body = JSON.parse(rawBody);
    } catch (parseErr) {
      return jsonResponse_({ ok: false, error: "JSON inválido en el cuerpo de la petición." });
    }

    if (!isValidToken_(body.token)) {
      return jsonResponse_({ ok: false, error: "Token inválido o ausente." });
    }

    locked = lock.tryLock(15000);
    if (!locked) {
      return jsonResponse_({
        ok: false,
        error: "El libro está ocupado procesando otra operación. Intenta de nuevo en unos segundos."
      });
    }

    var action = normalizeText_(body.action);
    var result;

    switch (action) {
      case "add":
        result = handleAddExpense_(body);
        break;
      case "addIncome":
        result = handleAddIncome_(body);
        break;
      case "moveIncome":
        result = handleMoveIncome_(body);
        break;
      case "deleteIncome":
        result = handleDeleteIncome_(body);
        break;
      case "importLegacyIncomes":
        result = handleImportLegacyIncomes_(body);
        break;
      case "saveIncome":
        result = handleSaveIncome_(body);
        break;
      case "updateStatus":
        result = handleUpdateStatus_(body);
        break;
      case "markCardPaid":
        result = handleMarkCardPaid_(body);
        break;
      case "loadFixedExpenses":
        result = handleLoadFixedExpenses_(body);
        break;
      default:
        result = { ok: false, error: "Acción POST no soportada: " + (action || "(vacía)") };
        break;
    }

    SpreadsheetApp.flush();
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

/* ============================================================================
 * HANDLERS DE ENDPOINTS
 * ========================================================================== */

function handlePing_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var missing = [];
  var required = [SHEET_GASTOS, SHEET_INGRESOS, SHEET_CONFIG];

  for (var i = 0; i < required.length; i++) {
    if (!ss.getSheetByName(required[i])) {
      missing.push(required[i]);
    }
  }

  if (missing.length > 0) {
    return {
      ok: false,
      sheetTitle: ss.getName(),
      message: "Faltan pestañas requeridas: " + missing.join(", "),
      error: "Faltan pestañas requeridas: " + missing.join(", ")
    };
  }

  var hasIncomeLog = Boolean(ss.getSheetByName(SHEET_REGISTRO_INGRESOS));

  return {
    ok: true,
    sheetTitle: ss.getName(),
    hasIncomeLog: hasIncomeLog,
    message: "Conexión exitosa con \"" + ss.getName() + "\". Todas las pestañas requeridas están disponibles."
  };
}

function handleSummary_(anioParam, mesParam) {
  var anio = parseInt(anioParam, 10);
  var mes = canonicalMonth_(mesParam);

  if (!anio || isNaN(anio)) {
    return { ok: false, error: "Parámetro 'anio' inválido." };
  }
  if (!mes) {
    return { ok: false, error: "Parámetro 'mes' inválido: " + mesParam };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone() || "America/Bogota";
  var sheetIngresos = getRequiredSheet_(ss, SHEET_INGRESOS);
  var sheetGastos = getRequiredSheet_(ss, SHEET_GASTOS);

  // 1. Leer totales de ingresos del año + mes (fuente compatible con Dashboard Anual)
  var ingresos = readIncomeForMonth_(sheetIngresos, anio, mes);

  // 2. Leer detalle de Registro_Ingresos (si existe) + totales en Cajitas/Bolsillos y Apartado para Tarjeta
  var incomeDetails = readIncomeLogSummary_(ss, tz, anio, mes);

  // Ingresos libres en cuenta: excluyen tanto Cajitas/Bolsillos (ahorro) como Apartado para Tarjeta
  var ingresosLibresQ1 = ingresos.q1 - incomeDetails.ahorroMes.q1 - incomeDetails.apartadoTarjetaMes.q1;
  var ingresosLibresQ2 = ingresos.q2 - incomeDetails.ahorroMes.q2 - incomeDetails.apartadoTarjetaMes.q2;
  var ingresosLibresOtros = ingresos.otros - incomeDetails.ahorroMes.otros - incomeDetails.apartadoTarjetaMes.otros;
  var ingresosLibresTotal = ingresos.total - incomeDetails.ahorroMes.total - incomeDetails.apartadoTarjetaMes.total;

  // 3. Leer gastos del año + mes (y tarjetas pendientes del mes anterior)
  var mesIdx = MESES.indexOf(mes);
  var prevAnio = mesIdx === 0 ? anio - 1 : anio;
  var prevMes = mesIdx === 0 ? MESES[11] : MESES[mesIdx - 1];
  var prevPendingTotal = 0;
  var prevPendingCount = 0;
  var prevPendingByMedio = {};

  var lastRowA = getLastUsedRowInColumnA_(sheetGastos);
  var movimientos = [];
  var gastosQ1 = 0;
  var gastosQ2 = 0;
  var gastosSinQuincena = 0;
  var gastosPagadosQ1 = 0;
  var gastosPagadosQ2 = 0;
  var gastosPagadosSinQuincena = 0;
  var fijosCargados = false;

  if (lastRowA >= 2) {
    var numRows = lastRowA - 1;
    var range = sheetGastos.getRange(2, 1, numRows, 11);
    var values = range.getValues();
    var displayValues = range.getDisplayValues();

    for (var i = 0; i < values.length; i++) {
      var row = values[i];
      var disp = displayValues[i];
      var fechaRaw = row[0];
      if (fechaRaw === "" || fechaRaw === null || fechaRaw === undefined) {
        continue;
      }

      var fechaIso = formatCellDate_(fechaRaw, tz);
      var parsed = parseISODate_(fechaIso);

      var rowAnio = parseInt(row[1], 10);
      if ((!rowAnio || isNaN(rowAnio)) && parsed) {
        rowAnio = parsed.year;
      }

      var rowMes = canonicalMonth_(row[2]);
      if (!rowMes && parsed) {
        rowMes = MESES[parsed.month - 1];
      }

      var isCurrent = (rowAnio === anio && rowMes === mes);
      var isPrev = (rowAnio === prevAnio && rowMes === prevMes);

      if (!isCurrent && !isPrev) {
        continue;
      }

      var quincena = normalizeText_(row[3]);
      var medio = normalizeText_(row[4]);
      var concepto = normalizeText_(row[5]);
      var valor = toIntegerCOP_(row[6]);
      var categoria = normalizeText_(row[7]);
      var tipo = normalizeText_(row[8]);
      var cuotas = normalizeCuotas_(row[9], disp[9]);
      var estado = normalizeText_(row[10]) || "Pendiente";

      if (isPrev) {
        if (estado === "Cobrado (Por Pagar)") {
          prevPendingTotal += valor;
          prevPendingCount++;
          var mKey = medio || "OTRO";
          if (!prevPendingByMedio[mKey]) {
            prevPendingByMedio[mKey] = { medio: mKey, total: 0, count: 0 };
          }
          prevPendingByMedio[mKey].total += valor;
          prevPendingByMedio[mKey].count++;
        }
        continue;
      }

      if (tipo === "Fijo") {
        fijosCargados = true;
      }

      if (quincena === "1ra Quincena") {
        gastosQ1 += valor;
        if (estado === "Pagado") gastosPagadosQ1 += valor;
      } else if (quincena === "2da Quincena") {
        gastosQ2 += valor;
        if (estado === "Pagado") gastosPagadosQ2 += valor;
      } else {
        gastosSinQuincena += valor;
        if (estado === "Pagado") gastosPagadosSinQuincena += valor;
      }

      movimientos.push({
        rowNumber: i + 2,
        fecha: fechaIso,
        quincena: quincena,
        medio: medio,
        concepto: concepto,
        valor: valor,
        categoria: categoria,
        tipo: tipo,
        cuotas: cuotas,
        estado: estado
      });
    }
  }

  movimientos.sort(function (a, b) {
    if (a.fecha !== b.fecha) {
      return a.fecha < b.fecha ? 1 : -1;
    }
    return b.rowNumber - a.rowNumber;
  });

  var gastosTotal = gastosQ1 + gastosQ2 + gastosSinQuincena;
  var gastosPagadosTotal = gastosPagadosQ1 + gastosPagadosQ2 + gastosPagadosSinQuincena;

  var prevPendingList = [];
  for (var pmKey in prevPendingByMedio) {
    if (prevPendingByMedio.hasOwnProperty(pmKey)) {
      prevPendingList.push(prevPendingByMedio[pmKey]);
    }
  }
  prevPendingList.sort(function (a, b) {
    return b.total - a.total;
  });

  // Detectar saldos previos en la hoja Ingresos que aún no tienen filas detalladas en Registro_Ingresos
  var saldosSinDetallar = computeUntrackedLegacyIncomes_(ingresos, incomeDetails.rubrosConDetalle);

  return {
    ok: true,
    anio: anio,
    mes: mes,
    ingresos: ingresos,
    ingresosLibres: {
      q1: ingresosLibresQ1,
      q2: ingresosLibresQ2,
      otros: ingresosLibresOtros,
      total: ingresosLibresTotal
    },
    ahorroCajitas: {
      q1: incomeDetails.ahorroMes.q1,
      q2: incomeDetails.ahorroMes.q2,
      otros: incomeDetails.ahorroMes.otros,
      total: incomeDetails.ahorroMes.total,
      acumuladoTotal: incomeDetails.acumuladoAhorroTotal,
      acumuladoPorCuenta: incomeDetails.acumuladoAhorroPorCuenta
    },
    apartadoTarjeta: incomeDetails.apartadoTarjetaMes,
    resumenCuentasMes: incomeDetails.resumenCuentasMes,
    ingresosDetalle: incomeDetails.movimientos,
    saldosSinDetallar: saldosSinDetallar,
    gastosQuincena: {
      q1: gastosQ1,
      q2: gastosQ2,
      sinQuincena: gastosSinQuincena,
      total: gastosTotal
    },
    gastosPagados: {
      q1: gastosPagadosQ1,
      q2: gastosPagadosQ2,
      sinQuincena: gastosPagadosSinQuincena,
      total: gastosPagadosTotal
    },
    enCuentaHoy: {
      q1: ingresosLibresQ1 - gastosPagadosQ1,
      q2: ingresosLibresQ2 - gastosPagadosQ2,
      total: ingresosLibresTotal - gastosPagadosTotal
    },
    tarjetasMesAnterior: {
      anio: prevAnio,
      mes: prevMes,
      total: prevPendingTotal,
      count: prevPendingCount,
      porMedio: prevPendingList
    },
    disponible: {
      q1: ingresos.q1 - gastosQ1,
      q2: ingresos.q2 - gastosQ2,
      total: ingresos.total - gastosTotal,
      paraGastarQ1: (ingresosLibresQ1 + incomeDetails.apartadoTarjetaMes.q1) - gastosQ1,
      paraGastarQ2: (ingresosLibresQ2 + incomeDetails.apartadoTarjetaMes.q2) - gastosQ2,
      paraGastarTotal: (ingresosLibresTotal + incomeDetails.apartadoTarjetaMes.total) - gastosTotal
    },
    movimientos: movimientos,
    fijosCargados: fijosCargados
  };
}

function handleAddExpense_(body) {
  var fechaStr = normalizeText_(body.fecha);
  var parsedDate = parseISODate_(fechaStr);
  if (!parsedDate) {
    return { ok: false, error: "Fecha inválida. Debe tener formato YYYY-MM-DD." };
  }

  var quincena = normalizeText_(body.quincena);
  if (QUINCENAS.indexOf(quincena) === -1) {
    return { ok: false, error: "Quincena inválida: " + quincena };
  }

  var medio = normalizeText_(body.medio);
  if (MEDIOS_PAGO.indexOf(medio) === -1) {
    return { ok: false, error: "Medio de pago inválido: " + medio };
  }

  var concepto = normalizeText_(body.concepto);
  if (!concepto) {
    return { ok: false, error: "El concepto es obligatorio." };
  }

  var valor = toIntegerCOP_(body.valor);
  if (isNaN(valor) || valor < 0) {
    return { ok: false, error: "El valor en COP debe ser un número mayor o igual a 0." };
  }

  var categoria = normalizeText_(body.categoria);
  if (CATEGORIAS.indexOf(categoria) === -1) {
    return { ok: false, error: "Categoría inválida: " + categoria };
  }

  var totalCuotas = parseInt(body.totalCuotas, 10);
  if (isNaN(totalCuotas) || totalCuotas < 1) {
    totalCuotas = 1;
  }
  if (totalCuotas > 60) {
    return { ok: false, error: "El número máximo permitido de cuotas es 60." };
  }

  var programarFuturas = Boolean(body.programarFuturas);
  var defaultEstado = (medio === "EFECTIVO / DÉBITO") ? "Pagado" : "Cobrado (Por Pagar)";
  var estadoReq = normalizeText_(body.estado);
  var estadoInicial = (ESTADOS.indexOf(estadoReq) !== -1) ? estadoReq : defaultEstado;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getRequiredSheet_(ss, SHEET_GASTOS);
  var nextRow = Math.max(2, getLastUsedRowInColumnA_(sheet) + 1);

  var insertedRows = [];

  if (totalCuotas > 1 && programarFuturas) {
    for (var i = 1; i <= totalCuotas; i++) {
      var target = addMonthsSafe_(parsedDate.year, parsedDate.month, parsedDate.day, i - 1);
      var dateObj = new Date(target.year, target.month - 1, target.day);
      var cuotaConcepto = concepto + " (Cuota " + i + " de " + totalCuotas + ")";
      var cuotaEstado = (i === 1) ? estadoInicial : "Pendiente";
      var cuotaLabel = i + "/" + totalCuotas;

      writeExpenseRow_(
        sheet,
        nextRow,
        dateObj,
        quincena,
        medio,
        cuotaConcepto,
        valor,
        categoria,
        "Cuota (Diferido)",
        cuotaLabel,
        cuotaEstado
      );

      insertedRows.push({
        rowNumber: nextRow,
        fecha: formatISODate_(target.year, target.month, target.day),
        concepto: cuotaConcepto,
        cuotas: cuotaLabel,
        estado: cuotaEstado
      });
      nextRow++;
    }
  } else {
    var singleDate = new Date(parsedDate.year, parsedDate.month - 1, parsedDate.day);
    var singleTipo = totalCuotas > 1
      ? "Cuota (Diferido)"
      : (TIPOS.indexOf(normalizeText_(body.tipo)) !== -1 ? normalizeText_(body.tipo) : "Variable");
    var singleCuotas = totalCuotas > 1 ? ("1/" + totalCuotas) : "1/1";

    writeExpenseRow_(
      sheet,
      nextRow,
      singleDate,
      quincena,
      medio,
      concepto,
      valor,
      categoria,
      singleTipo,
      singleCuotas,
      estadoInicial
    );

    insertedRows.push({
      rowNumber: nextRow,
      fecha: fechaStr,
      concepto: concepto,
      cuotas: singleCuotas,
      estado: estadoInicial
    });
  }

  return {
    ok: true,
    rowsCreated: insertedRows.length,
    insertedRows: insertedRows,
    message: insertedRows.length > 1
      ? "Se registraron " + insertedRows.length + " cuotas en Registro_Gastos."
      : "Gasto registrado correctamente en la fila " + insertedRows[0].rowNumber + "."
  };
}

/**
 * Registra un ingreso detallado en Registro_Ingresos y sincroniza los totales en la pestaña Ingresos.
 * Preserva automáticamente cualquier saldo previo que ya existiera en la pestaña Ingresos.
 */
function handleAddIncome_(body) {
  var fechaStr = normalizeText_(body.fecha);
  var parsedDate = parseISODate_(fechaStr);
  if (!parsedDate) {
    return { ok: false, error: "Fecha inválida. Debe tener formato YYYY-MM-DD." };
  }

  var anio = parseInt(body.anio, 10) || parsedDate.year;
  var mes = canonicalMonth_(body.mes) || MESES[parsedDate.month - 1];
  if (!anio || anio < 2020 || anio > 2100) {
    return { ok: false, error: "Año inválido." };
  }
  if (!mes) {
    return { ok: false, error: "Mes inválido." };
  }

  var rubro = normalizeRubroIngreso_(body.rubro);
  if (!rubro) {
    return { ok: false, error: "Rubro inválido (usa 1ra Quincena, 2da Quincena u Otros Ingresos)." };
  }

  var categoria = normalizeText_(body.categoria) || "Otros";
  if (CATEGORIAS_INGRESO.indexOf(categoria) === -1) {
    categoria = "Otros";
  }

  var concepto = normalizeText_(body.concepto);
  if (!concepto) {
    return { ok: false, error: "El concepto del ingreso es obligatorio." };
  }

  var valor = toIntegerCOP_(body.valor);
  if (isNaN(valor) || valor <= 0) {
    return { ok: false, error: "El valor en COP debe ser mayor a 0." };
  }

  var cuenta = normalizeText_(body.cuenta) || "Nequi";
  if (CUENTAS_INGRESO.indexOf(cuenta) === -1) {
    return { ok: false, error: "Cuenta / ubicación inválida: " + cuenta };
  }

  var defaultDisp = defaultDisponibilidadForCuenta_(cuenta);
  var dispReq = normalizeText_(body.disponibilidad);
  var disponibilidad = (DISPONIBILIDADES_INGRESO.indexOf(dispReq) !== -1) ? dispReq : defaultDisp;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetIngresos = getRequiredSheet_(ss, SHEET_INGRESOS);
  var sheetLog = ensureIncomeLogSheet_(ss);

  // Preservar cualquier saldo previo que existiera en la hoja Ingresos antes de usar Registro_Ingresos
  var migratedPrior = migrateLegacyIncomeIfNeeded_(sheetIngresos, sheetLog, anio, mes, rubro);

  var nextRow = Math.max(2, getLastUsedRowInColumnA_(sheetLog) + 1);
  var dateObj = new Date(parsedDate.year, parsedDate.month - 1, parsedDate.day);

  writeIncomeLogRow_(
    sheetLog,
    nextRow,
    dateObj,
    anio,
    mes,
    rubro,
    categoria,
    concepto,
    valor,
    cuenta,
    disponibilidad
  );

  // Sincronizar totales del mes en la pestaña Ingresos (mantiene Dashboard Anual y Control Mensual)
  var synced = syncIncomeSummaryRow_(sheetIngresos, sheetLog, anio, mes);

  return {
    ok: true,
    rowNumber: nextRow,
    anio: anio,
    mes: mes,
    migratedPrior: migratedPrior,
    ingresos: synced,
    message: "Ingreso \"" + concepto + "\" registrado en " + cuenta + "."
  };
}

/**
 * Mueve un ingreso existente entre cuentas/cajitas/bolsillos y actualiza su disponibilidad.
 * Si se envía un 'monto' parcial (0 < monto < valor actual), divide la fila automáticamente:
 * resta 'monto' de la fila original y crea una nueva fila en la cuenta destino sin duplicar ingresos.
 */
function handleMoveIncome_(body) {
  var rowNumber = parseInt(body.rowNumber, 10);
  var concepto = normalizeText_(body.concepto);
  var cuenta = normalizeText_(body.cuenta);

  if (!rowNumber || isNaN(rowNumber) || rowNumber < 2) {
    return { ok: false, error: "Número de fila inválido." };
  }
  if (!concepto) {
    return { ok: false, error: "El concepto es obligatorio para validar la fila." };
  }
  if (CUENTAS_INGRESO.indexOf(cuenta) === -1) {
    return { ok: false, error: "Cuenta destino inválida: " + cuenta };
  }

  var dispReq = normalizeText_(body.disponibilidad);
  var disponibilidad = (DISPONIBILIDADES_INGRESO.indexOf(dispReq) !== -1)
    ? dispReq
    : defaultDisponibilidadForCuenta_(cuenta);

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetLog = ss.getSheetByName(SHEET_REGISTRO_INGRESOS);
  if (!sheetLog) {
    return { ok: false, error: "No existe la pestaña Registro_Ingresos todavía." };
  }

  var lastRowA = getLastUsedRowInColumnA_(sheetLog);
  if (rowNumber > lastRowA) {
    return { ok: false, error: "La fila " + rowNumber + " no existe. Actualiza el resumen." };
  }

  var rowVals = sheetLog.getRange(rowNumber, 1, 1, 9).getValues()[0];
  var sheetConcepto = normalizeText_(rowVals[5]);
  if (sheetConcepto !== concepto) {
    return {
      ok: false,
      error: "El concepto de la fila " + rowNumber + " no coincide (\"" + sheetConcepto + "\" vs \"" + concepto + "\"). Actualiza el resumen e intenta de nuevo."
    };
  }

  var originalValor = toIntegerCOP_(rowVals[6]);
  var hasMonto = body.monto !== undefined && body.monto !== null && body.monto !== "";
  var monto = hasMonto ? toIntegerCOP_(body.monto) : originalValor;

  if (hasMonto) {
    if (isNaN(monto) || monto <= 0) {
      return { ok: false, error: "El monto a mover debe ser mayor a 0." };
    }
    if (monto > originalValor) {
      return {
        ok: false,
        error: "El monto a mover ($" + monto + ") supera el valor actual de este ingreso ($" + originalValor + ")."
      };
    }
  }

  // Movimiento parcial: dividir la fila sin alterar el total mensual de la hoja Ingresos
  if (monto < originalValor) {
    var remaining = originalValor - monto;
    var tz = ss.getSpreadsheetTimeZone() || "America/Bogota";
    var origDateIso = formatCellDate_(rowVals[0], tz);
    var parsedMoveDate = parseISODate_(normalizeText_(body.fechaMovimiento)) || parseISODate_(origDateIso);
    var moveDateObj = parsedMoveDate
      ? new Date(parsedMoveDate.year, parsedMoveDate.month - 1, parsedMoveDate.day)
      : (rowVals[0] instanceof Date ? rowVals[0] : new Date());

    var origAnio = parseInt(rowVals[1], 10) || (parsedMoveDate ? parsedMoveDate.year : new Date().getFullYear());
    var origMes = canonicalMonth_(rowVals[2]) || (parsedMoveDate ? MESES[parsedMoveDate.month - 1] : MESES[0]);
    var origRubro = normalizeRubroIngreso_(rowVals[3]) || "Otros Ingresos";
    var origCategoria = normalizeText_(rowVals[4]) || "Otros";

    var defaultSplitConcepto = (disponibilidad === "Ahorro / Cajita / Bolsillo")
      ? ("Ahorro: " + concepto)
      : (disponibilidad === "Apartado para Tarjeta")
        ? ("Pago tarjeta: " + concepto)
        : ("Traslado: " + concepto);
    var nuevoConcepto = normalizeText_(body.nuevoConcepto) || defaultSplitConcepto;

    // 1. Reducir la fila original
    sheetLog.getRange(rowNumber, 7).setValue(remaining).setNumberFormat("$#,##0");

    // 2. Crear la nueva fila con el monto movido en la cuenta/cajita destino
    var nextRow = Math.max(2, lastRowA + 1);
    writeIncomeLogRow_(
      sheetLog,
      nextRow,
      moveDateObj,
      origAnio,
      origMes,
      origRubro,
      origCategoria,
      nuevoConcepto,
      monto,
      cuenta,
      disponibilidad
    );

    return {
      ok: true,
      split: true,
      rowNumber: rowNumber,
      newRowNumber: nextRow,
      concepto: concepto,
      nuevoConcepto: nuevoConcepto,
      movedAmount: monto,
      remainingAmount: remaining,
      cuenta: cuenta,
      disponibilidad: disponibilidad,
      message: "Se movieron " + formatCOPText_(monto) + " a " + cuenta + " (quedan " + formatCOPText_(remaining) + " en el ingreso original)."
    };
  }

  // Movimiento total de la fila
  sheetLog.getRange(rowNumber, 8, 1, 2).setValues([[cuenta, disponibilidad]]);

  return {
    ok: true,
    split: false,
    rowNumber: rowNumber,
    concepto: concepto,
    cuenta: cuenta,
    disponibilidad: disponibilidad,
    message: "\"" + concepto + "\" movido a " + cuenta + " (" + disponibilidad + ")."
  };
}

/**
 * Elimina un movimiento de Registro_Ingresos (validando el concepto) y recalcula la hoja Ingresos.
 */
function handleDeleteIncome_(body) {
  var rowNumber = parseInt(body.rowNumber, 10);
  var concepto = normalizeText_(body.concepto);

  if (!rowNumber || isNaN(rowNumber) || rowNumber < 2) {
    return { ok: false, error: "Número de fila inválido." };
  }
  if (!concepto) {
    return { ok: false, error: "El concepto es obligatorio para validar la eliminación." };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetIngresos = getRequiredSheet_(ss, SHEET_INGRESOS);
  var sheetLog = ss.getSheetByName(SHEET_REGISTRO_INGRESOS);
  if (!sheetLog) {
    return { ok: false, error: "No existe la pestaña Registro_Ingresos." };
  }

  var lastRowA = getLastUsedRowInColumnA_(sheetLog);
  if (rowNumber > lastRowA) {
    return { ok: false, error: "La fila " + rowNumber + " no existe. Actualiza el resumen." };
  }

  var rowVals = sheetLog.getRange(rowNumber, 1, 1, 9).getValues()[0];
  var sheetConcepto = normalizeText_(rowVals[5]);
  if (sheetConcepto !== concepto) {
    return {
      ok: false,
      error: "El concepto de la fila no coincide (\"" + sheetConcepto + "\" vs \"" + concepto + "\"). Actualiza el resumen."
    };
  }

  var anio = parseInt(rowVals[1], 10);
  var mes = canonicalMonth_(rowVals[2]);
  var deletedRubro = normalizeRubroIngreso_(rowVals[3]);

  sheetLog.deleteRow(rowNumber);

  var synced = null;
  if (anio && mes) {
    synced = syncIncomeSummaryRow_(sheetIngresos, sheetLog, anio, mes, deletedRubro);
  }

  return {
    ok: true,
    anio: anio,
    mes: mes,
    ingresos: synced,
    message: "Ingreso \"" + concepto + "\" eliminado y totales actualizados."
  };
}

/**
 * Importa explícitamente los saldos previos de la hoja Ingresos (que aún no tienen detalle en
 * Registro_Ingresos) para que aparezcan en Detalle de Ingresos y puedan ubicarse o dividirse.
 */
function handleImportLegacyIncomes_(body) {
  var anio = parseInt(body.anio, 10);
  var mes = canonicalMonth_(body.mes);

  if (!anio || isNaN(anio)) {
    return { ok: false, error: "Año inválido." };
  }
  if (!mes) {
    return { ok: false, error: "Mes inválido." };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetIngresos = getRequiredSheet_(ss, SHEET_INGRESOS);
  var sheetLog = ensureIncomeLogSheet_(ss);

  var imported = 0;
  for (var i = 0; i < RUBROS_INGRESO.length; i++) {
    if (migrateLegacyIncomeIfNeeded_(sheetIngresos, sheetLog, anio, mes, RUBROS_INGRESO[i])) {
      imported++;
    }
  }

  return {
    ok: true,
    anio: anio,
    mes: mes,
    importedCount: imported,
    message: imported > 0
      ? "Se importaron " + imported + " saldos previos a Detalle de Ingresos. Ahora ya puedes ubicarlos o mover una parte."
      : "Todos los ingresos de " + mes + " " + anio + " ya estaban detallados."
  };
}

/**
 * Endpoint legado mantenido por compatibilidad con colas offline previas.
 * Si se llama con campo/modo/valor actualiza la hoja Ingresos directamente.
 */
function handleSaveIncome_(body) {
  var anio = parseInt(body.anio, 10);
  var mes = canonicalMonth_(body.mes);
  var campo = normalizeText_(body.campo);
  var modo = normalizeText_(body.modo) || "reemplazar";
  var valor = toIntegerCOP_(body.valor);

  if (!anio || isNaN(anio) || anio < 2020 || anio > 2100) {
    return { ok: false, error: "Año inválido." };
  }
  if (!mes) {
    return { ok: false, error: "Mes inválido." };
  }

  var colMap = { q1: 3, q2: 4, otros: 5 };
  var targetCol = colMap[campo];
  if (!targetCol) {
    return { ok: false, error: "Campo de ingreso inválido (usa q1, q2 u otros)." };
  }
  if (modo !== "reemplazar" && modo !== "sumar") {
    return { ok: false, error: "Modo inválido (usa reemplazar o sumar)." };
  }
  if (isNaN(valor) || valor < 0) {
    return { ok: false, error: "El monto de ingreso debe ser mayor o igual a 0." };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getRequiredSheet_(ss, SHEET_INGRESOS);
  var found = findOrCreateIncomeSummaryRow_(sheet, anio, mes);

  var currentVal = toIntegerCOP_(sheet.getRange(found.rowNumber, targetCol).getValue());
  var newVal = (modo === "sumar") ? (currentVal + valor) : valor;

  sheet.getRange(found.rowNumber, targetCol).setValue(newVal).setNumberFormat("$#,##0");

  var updatedValues = sheet.getRange(found.rowNumber, 3, 1, 3).getValues()[0];
  var q1 = toIntegerCOP_(updatedValues[0]);
  var q2 = toIntegerCOP_(updatedValues[1]);
  var otros = toIntegerCOP_(updatedValues[2]);

  return {
    ok: true,
    anio: anio,
    mes: mes,
    rowNumber: found.rowNumber,
    createdRow: found.createdRow,
    ingresos: {
      q1: q1,
      q2: q2,
      otros: otros,
      total: q1 + q2 + otros
    },
    message: "Ingresos de " + mes + " " + anio + " actualizados."
  };
}

function handleUpdateStatus_(body) {
  var rowNumber = parseInt(body.rowNumber, 10);
  var concepto = normalizeText_(body.concepto);
  var estado = normalizeText_(body.estado);

  if (!rowNumber || isNaN(rowNumber) || rowNumber < 2) {
    return { ok: false, error: "Número de fila inválido." };
  }
  if (!concepto) {
    return { ok: false, error: "El concepto es requerido para verificar la fila." };
  }
  if (ESTADOS.indexOf(estado) === -1) {
    return { ok: false, error: "Estado inválido: " + estado };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getRequiredSheet_(ss, SHEET_GASTOS);
  var lastRowA = getLastUsedRowInColumnA_(sheet);

  if (rowNumber > lastRowA) {
    return {
      ok: false,
      error: "La fila " + rowNumber + " no existe en Registro_Gastos. Actualiza el resumen."
    };
  }

  var sheetConcepto = normalizeText_(sheet.getRange(rowNumber, 6).getValue());
  if (sheetConcepto !== concepto) {
    return {
      ok: false,
      error: "El concepto de la fila " + rowNumber + " no coincide (\"" + sheetConcepto + "\" vs \"" + concepto + "\"). Actualiza el resumen antes de editar."
    };
  }

  sheet.getRange(rowNumber, 11).setValue(estado);

  return {
    ok: true,
    rowNumber: rowNumber,
    concepto: concepto,
    estado: estado,
    message: "Estado actualizado a \"" + estado + "\"."
  };
}

function handleMarkCardPaid_(body) {
  var anio = parseInt(body.anio, 10);
  var mes = canonicalMonth_(body.mes);
  var medio = normalizeText_(body.medio);
  var quincena = normalizeText_(body.quincena) || "ALL";

  if (!anio || isNaN(anio)) {
    return { ok: false, error: "Año inválido." };
  }
  if (!mes) {
    return { ok: false, error: "Mes inválido." };
  }
  if (MEDIOS_PAGO.indexOf(medio) === -1) {
    return { ok: false, error: "Medio de pago inválido: " + medio };
  }
  if (quincena !== "ALL" && QUINCENAS.indexOf(quincena) === -1) {
    return { ok: false, error: "Filtro de quincena inválido: " + quincena };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone() || "America/Bogota";
  var sheet = getRequiredSheet_(ss, SHEET_GASTOS);
  var lastRowA = getLastUsedRowInColumnA_(sheet);

  var updatedCount = 0;
  var totalAmount = 0;

  if (lastRowA >= 2) {
    var values = sheet.getRange(2, 1, lastRowA - 1, 11).getValues();
    for (var i = 0; i < values.length; i++) {
      var row = values[i];
      if (row[0] === "" || row[0] === null || row[0] === undefined) {
        continue;
      }

      var parsed = parseISODate_(formatCellDate_(row[0], tz));
      var rowAnio = parseInt(row[1], 10);
      if ((!rowAnio || isNaN(rowAnio)) && parsed) {
        rowAnio = parsed.year;
      }
      var rowMes = canonicalMonth_(row[2]);
      if (!rowMes && parsed) {
        rowMes = MESES[parsed.month - 1];
      }

      var rowQuincena = normalizeText_(row[3]);
      var rowMedio = normalizeText_(row[4]);
      var rowEstado = normalizeText_(row[10]);

      var matchesPeriod = (rowAnio === anio && rowMes === mes);
      var matchesMedio = (rowMedio === medio);
      var matchesQuincena = (quincena === "ALL" || rowQuincena === quincena);

      if (matchesPeriod && matchesMedio && matchesQuincena && rowEstado === "Cobrado (Por Pagar)") {
        sheet.getRange(i + 2, 11).setValue("Pagado");
        updatedCount++;
        totalAmount += toIntegerCOP_(row[6]);
      }
    }
  }

  return {
    ok: true,
    anio: anio,
    mes: mes,
    medio: medio,
    quincena: quincena,
    updatedCount: updatedCount,
    totalAmount: totalAmount,
    message: updatedCount > 0
      ? "Se marcaron como Pagado " + updatedCount + " movimientos de " + medio + "."
      : "No había movimientos en estado \"Cobrado (Por Pagar)\" para " + medio + "."
  };
}

function handleLoadFixedExpenses_(body) {
  var anio = parseInt(body.anio, 10);
  var mes = canonicalMonth_(body.mes);

  if (!anio || isNaN(anio)) {
    return { ok: false, error: "Año inválido." };
  }
  if (!mes) {
    return { ok: false, error: "Mes inválido." };
  }

  var monthIndex = MESES.indexOf(mes) + 1;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone() || "America/Bogota";
  var sheetConfig = getRequiredSheet_(ss, SHEET_CONFIG);
  var sheetGastos = getRequiredSheet_(ss, SHEET_GASTOS);

  var cfgLastRow = sheetConfig.getLastRow();
  if (cfgLastRow < 2) {
    return { ok: false, error: "La pestaña Configuración está vacía." };
  }

  var cfgData = sheetConfig.getRange(1, 1, cfgLastRow, 8).getValues();
  var cfgDisplay = sheetConfig.getRange(1, 1, cfgLastRow, 8).getDisplayValues();
  var headerRowIdx = -1;

  for (var r = 0; r < cfgData.length; r++) {
    var colA = stripAccents_(normalizeText_(cfgData[r][0])).toLowerCase();
    var colD = stripAccents_(normalizeText_(cfgData[r][3])).toLowerCase();
    if (colA === "dia" && colD === "concepto") {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx === -1) {
    return {
      ok: false,
      error: "No se encontró la tabla Plantilla de Gastos Fijos Mensuales (encabezados 'Día' en A y 'Concepto' en D)."
    };
  }

  var templateItems = [];
  for (var t = headerRowIdx + 1; t < cfgData.length; t++) {
    var tRow = cfgData[t];
    var tDisp = cfgDisplay[t];
    var diaRaw = tRow[0];
    var concepto = normalizeText_(tRow[3]);

    if ((diaRaw === "" || diaRaw === null || diaRaw === undefined) && !concepto) {
      break;
    }
    if (!concepto) {
      continue;
    }

    var dia = parseInt(diaRaw, 10);
    if (isNaN(dia) || dia < 1) {
      dia = 1;
    }

    var quincena = normalizeText_(tRow[1]) || (dia <= 15 ? "1ra Quincena" : "2da Quincena");
    var medio = normalizeText_(tRow[2]) || "OTRO";
    var valor = toIntegerCOP_(tRow[4]);
    var categoria = normalizeText_(tRow[5]) || "Otros / Imprevistos";
    var tipo = normalizeText_(tRow[6]) || "Fijo";
    var cuotas = normalizeCuotas_(tRow[7], tDisp[7]);

    templateItems.push({
      dia: dia,
      quincena: quincena,
      medio: medio,
      concepto: concepto,
      valor: valor,
      categoria: categoria,
      tipo: tipo,
      cuotas: cuotas
    });
  }

  if (templateItems.length === 0) {
    return { ok: false, error: "La plantilla de gastos fijos no tiene filas para cargar." };
  }

  var existingFixed = {};
  var lastRowA = getLastUsedRowInColumnA_(sheetGastos);

  if (lastRowA >= 2) {
    var gastosValues = sheetGastos.getRange(2, 1, lastRowA - 1, 11).getValues();
    for (var g = 0; g < gastosValues.length; g++) {
      var gRow = gastosValues[g];
      if (gRow[0] === "" || gRow[0] === null || gRow[0] === undefined) {
        continue;
      }

      var gParsed = parseISODate_(formatCellDate_(gRow[0], tz));
      var gAnio = parseInt(gRow[1], 10);
      if ((!gAnio || isNaN(gAnio)) && gParsed) {
        gAnio = gParsed.year;
      }
      var gMes = canonicalMonth_(gRow[2]);
      if (!gMes && gParsed) {
        gMes = MESES[gParsed.month - 1];
      }

      var gTipo = normalizeText_(gRow[8]);
      var gConcepto = normalizeText_(gRow[5]);

      if (gAnio === anio && gMes === mes && gTipo === "Fijo" && gConcepto) {
        existingFixed[gConcepto.toLowerCase()] = true;
      }
    }
  }

  var maxDay = daysInMonth_(anio, monthIndex);
  var nextRow = Math.max(2, lastRowA + 1);
  var insertedCount = 0;
  var skippedCount = 0;

  for (var k = 0; k < templateItems.length; k++) {
    var item = templateItems[k];
    var key = item.concepto.toLowerCase();

    if (existingFixed[key]) {
      skippedCount++;
      continue;
    }

    var safeDay = Math.min(item.dia, maxDay);
    var dateObj = new Date(anio, monthIndex - 1, safeDay);

    writeExpenseRow_(
      sheetGastos,
      nextRow,
      dateObj,
      item.quincena,
      item.medio,
      item.concepto,
      item.valor,
      item.categoria,
      item.tipo,
      item.cuotas,
      "Pendiente"
    );

    existingFixed[key] = true;
    nextRow++;
    insertedCount++;
  }

  return {
    ok: true,
    anio: anio,
    mes: mes,
    insertedCount: insertedCount,
    skippedCount: skippedCount,
    message: insertedCount > 0
      ? "Se cargaron " + insertedCount + " gastos fijos en " + mes + " " + anio + (skippedCount > 0 ? " (" + skippedCount + " ya existían)." : ".")
      : "Todos los gastos fijos de " + mes + " " + anio + " ya estaban cargados."
  };
}

/* ============================================================================
 * UTILIDADES DE REGISTRO_INGRESOS Y SINCRONIZACIÓN CON INGRESOS
 * ========================================================================== */

function ensureIncomeLogSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_REGISTRO_INGRESOS);
  if (sheet) {
    return sheet;
  }

  sheet = ss.insertSheet(SHEET_REGISTRO_INGRESOS);
  var headers = [[
    "Fecha",
    "Año",
    "Mes",
    "Rubro",
    "Categoría",
    "Concepto",
    "Valor (COP)",
    "Cuenta / Ubicación",
    "Disponibilidad"
  ]];

  sheet.getRange(1, 1, 1, 9)
    .setValues(headers)
    .setFontWeight("bold")
    .setBackground("#006A62")
    .setFontColor("#FFFFFF");
  sheet.setFrozenRows(1);
  return sheet;
}

function writeIncomeLogRow_(sheet, rowNumber, dateObj, anio, mes, rubro, categoria, concepto, valor, cuenta, disponibilidad) {
  sheet.getRange(rowNumber, 1, 1, 9).setValues([[
    dateObj,
    anio,
    mes,
    rubro,
    categoria,
    concepto,
    valor,
    cuenta,
    disponibilidad
  ]]);

  sheet.getRange(rowNumber, 1).setNumberFormat("yyyy-mm-dd");
  sheet.getRange(rowNumber, 2).setNumberFormat("0");
  sheet.getRange(rowNumber, 7).setNumberFormat("$#,##0");
}

function findOrCreateIncomeSummaryRow_(sheetIngresos, anio, mes) {
  var lastRowA = getLastUsedRowInColumnA_(sheetIngresos);
  if (lastRowA >= 2) {
    var data = sheetIngresos.getRange(2, 1, lastRowA - 1, 5).getValues();
    for (var i = 0; i < data.length; i++) {
      var rAnio = parseInt(data[i][0], 10);
      var rMes = canonicalMonth_(data[i][1]);
      if (rAnio === anio && rMes === mes) {
        var foundRow = i + 2;
        if (!sheetIngresos.getRange(foundRow, 6).getFormula()) {
          sheetIngresos.getRange(foundRow, 6)
            .setFormula("=SUM(C" + foundRow + ":E" + foundRow + ")")
            .setNumberFormat("$#,##0");
        }
        return { rowNumber: foundRow, createdRow: false };
      }
    }
  }

  var newRow = Math.max(2, lastRowA + 1);
  sheetIngresos.getRange(newRow, 1, 1, 5).setValues([[anio, mes, 0, 0, 0]]);
  sheetIngresos.getRange(newRow, 6).setFormula("=SUM(C" + newRow + ":E" + newRow + ")");
  sheetIngresos.getRange(newRow, 1).setNumberFormat("0");
  sheetIngresos.getRange(newRow, 3, 1, 4).setNumberFormat("$#,##0");
  return { rowNumber: newRow, createdRow: true };
}

/**
 * Si la hoja Ingresos ya tenía un saldo en (anio, mes, rubro) pero Registro_Ingresos aún no tiene
 * filas para ese rubro, crea un registro "Saldo previo en hoja Ingresos" para no perder ese monto.
 */
function migrateLegacyIncomeIfNeeded_(sheetIngresos, sheetLog, anio, mes, rubro) {
  var currentSummary = readIncomeForMonth_(sheetIngresos, anio, mes);
  var existingSummaryAmount = rubro === "1ra Quincena"
    ? currentSummary.q1
    : rubro === "2da Quincena"
      ? currentSummary.q2
      : currentSummary.otros;

  if (existingSummaryAmount <= 0) {
    return false;
  }

  var lastRowLog = getLastUsedRowInColumnA_(sheetLog);
  if (lastRowLog >= 2) {
    var rows = sheetLog.getRange(2, 1, lastRowLog - 1, 4).getValues();
    for (var i = 0; i < rows.length; i++) {
      var rAnio = parseInt(rows[i][1], 10);
      var rMes = canonicalMonth_(rows[i][2]);
      var rRubro = normalizeRubroIngreso_(rows[i][3]);
      if (rAnio === anio && rMes === mes && rRubro === rubro) {
        // Ya hay registros detallados para este rubro en este mes
        return false;
      }
    }
  }

  var monthIdx = MESES.indexOf(mes);
  var refDay = rubro === "2da Quincena" ? 16 : 1;
  var refDate = new Date(anio, monthIdx >= 0 ? monthIdx : 0, refDay);
  var nextRow = Math.max(2, lastRowLog + 1);
  var cat = rubro === "Otros Ingresos" ? "Otros" : "Salario / Nómina";

  writeIncomeLogRow_(
    sheetLog,
    nextRow,
    refDate,
    anio,
    mes,
    rubro,
    cat,
    "Saldo previo en hoja Ingresos (" + rubro + ")",
    existingSummaryAmount,
    "Sin asignar",
    "Disponible para gastar"
  );

  return true;
}

/**
 * Recalcula las columnas C/D/E de la pestaña Ingresos para (anio, mes) a partir de Registro_Ingresos.
 * Si un rubro tiene filas en Registro_Ingresos (o corresponde a un rubro recién eliminado), usa su suma exacta;
 * si nunca ha usado Registro_Ingresos, conserva intacto su saldo previo en la hoja Ingresos.
 */
function syncIncomeSummaryRow_(sheetIngresos, sheetLog, anio, mes, forceRubro) {
  var found = findOrCreateIncomeSummaryRow_(sheetIngresos, anio, mes);
  var current = readIncomeForMonth_(sheetIngresos, anio, mes);

  var hasRubro = { q1: false, q2: false, otros: false };
  var sums = { q1: 0, q2: 0, otros: 0 };

  var lastRowLog = getLastUsedRowInColumnA_(sheetLog);
  if (lastRowLog >= 2) {
    var rows = sheetLog.getRange(2, 1, lastRowLog - 1, 7).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][0] === "" || rows[i][0] === null || rows[i][0] === undefined) {
        continue;
      }
      var rAnio = parseInt(rows[i][1], 10);
      var rMes = canonicalMonth_(rows[i][2]);
      if (rAnio !== anio || rMes !== mes) {
        continue;
      }
      var rubro = normalizeRubroIngreso_(rows[i][3]);
      var val = toIntegerCOP_(rows[i][6]);
      if (rubro === "1ra Quincena") {
        hasRubro.q1 = true;
        sums.q1 += val;
      } else if (rubro === "2da Quincena") {
        hasRubro.q2 = true;
        sums.q2 += val;
      } else if (rubro === "Otros Ingresos") {
        hasRubro.otros = true;
        sums.otros += val;
      }
    }
  }

  var finalQ1 = (hasRubro.q1 || forceRubro === "1ra Quincena") ? sums.q1 : current.q1;
  var finalQ2 = (hasRubro.q2 || forceRubro === "2da Quincena") ? sums.q2 : current.q2;
  var finalOtros = (hasRubro.otros || forceRubro === "Otros Ingresos") ? sums.otros : current.otros;

  sheetIngresos.getRange(found.rowNumber, 3, 1, 3)
    .setValues([[finalQ1, finalQ2, finalOtros]])
    .setNumberFormat("$#,##0");

  return {
    q1: finalQ1,
    q2: finalQ2,
    otros: finalOtros,
    total: finalQ1 + finalQ2 + finalOtros
  };
}

function readIncomeLogSummary_(ss, tz, anio, mes) {
  var sheetLog = ss.getSheetByName(SHEET_REGISTRO_INGRESOS);
  var empty = {
    movimientos: [],
    ahorroMes: { q1: 0, q2: 0, otros: 0, total: 0 },
    apartadoTarjetaMes: { q1: 0, q2: 0, otros: 0, total: 0 },
    resumenCuentasMes: [],
    acumuladoAhorroTotal: 0,
    acumuladoAhorroPorCuenta: [],
    rubrosConDetalle: { q1: false, q2: false, otros: false }
  };

  if (!sheetLog) {
    return empty;
  }

  var lastRowA = getLastUsedRowInColumnA_(sheetLog);
  if (lastRowA < 2) {
    return empty;
  }

  var values = sheetLog.getRange(2, 1, lastRowA - 1, 9).getValues();
  var movimientos = [];
  var ahorroMes = { q1: 0, q2: 0, otros: 0, total: 0 };
  var apartadoTarjetaMes = { q1: 0, q2: 0, otros: 0, total: 0 };
  var cuentasMesMap = {};
  var acumuladoAhorroTotal = 0;
  var acumuladoAhorroMap = {};
  var rubrosConDetalle = { q1: false, q2: false, otros: false };

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (row[0] === "" || row[0] === null || row[0] === undefined) {
      continue;
    }

    var fechaIso = formatCellDate_(row[0], tz);
    var parsed = parseISODate_(fechaIso);
    var rAnio = parseInt(row[1], 10);
    if ((!rAnio || isNaN(rAnio)) && parsed) {
      rAnio = parsed.year;
    }
    var rMes = canonicalMonth_(row[2]);
    if (!rMes && parsed) {
      rMes = MESES[parsed.month - 1];
    }

    var rubro = normalizeRubroIngreso_(row[3]) || "Otros Ingresos";
    var categoria = normalizeText_(row[4]) || "Otros";
    var concepto = normalizeText_(row[5]);
    var valor = toIntegerCOP_(row[6]);
    var cuenta = normalizeText_(row[7]) || "Sin asignar";
    var dispRaw = normalizeText_(row[8]);
    var disponibilidad = (DISPONIBILIDADES_INGRESO.indexOf(dispRaw) !== -1)
      ? dispRaw
      : defaultDisponibilidadForCuenta_(cuenta);

    var isAhorro = (disponibilidad === "Ahorro / Cajita / Bolsillo");

    // Acumulado histórico en Cajitas y Bolsillos (todos los meses/años)
    if (isAhorro) {
      acumuladoAhorroTotal += valor;
      if (!acumuladoAhorroMap[cuenta]) {
        acumuladoAhorroMap[cuenta] = { cuenta: cuenta, total: 0, count: 0 };
      }
      acumuladoAhorroMap[cuenta].total += valor;
      acumuladoAhorroMap[cuenta].count += 1;
    }

    if (rAnio !== anio || rMes !== mes) {
      continue;
    }

    if (rubro === "1ra Quincena") rubrosConDetalle.q1 = true;
    else if (rubro === "2da Quincena") rubrosConDetalle.q2 = true;
    else rubrosConDetalle.otros = true;

    if (isAhorro) {
      ahorroMes.total += valor;
      if (rubro === "1ra Quincena") ahorroMes.q1 += valor;
      else if (rubro === "2da Quincena") ahorroMes.q2 += valor;
      else ahorroMes.otros += valor;
    } else if (disponibilidad === "Apartado para Tarjeta") {
      apartadoTarjetaMes.total += valor;
      if (rubro === "1ra Quincena") apartadoTarjetaMes.q1 += valor;
      else if (rubro === "2da Quincena") apartadoTarjetaMes.q2 += valor;
      else apartadoTarjetaMes.otros += valor;
    }

    var mapKey = cuenta + "::" + disponibilidad;
    if (!cuentasMesMap[mapKey]) {
      cuentasMesMap[mapKey] = {
        cuenta: cuenta,
        disponibilidad: disponibilidad,
        total: 0,
        count: 0
      };
    }
    cuentasMesMap[mapKey].total += valor;
    cuentasMesMap[mapKey].count += 1;

    movimientos.push({
      rowNumber: i + 2,
      fecha: fechaIso,
      anio: rAnio,
      mes: rMes,
      rubro: rubro,
      categoria: categoria,
      concepto: concepto,
      valor: valor,
      cuenta: cuenta,
      disponibilidad: disponibilidad
    });
  }

  movimientos.sort(function (a, b) {
    if (a.fecha !== b.fecha) {
      return a.fecha < b.fecha ? 1 : -1;
    }
    return b.rowNumber - a.rowNumber;
  });

  var resumenCuentasMes = [];
  for (var k in cuentasMesMap) {
    if (cuentasMesMap.hasOwnProperty(k)) {
      resumenCuentasMes.push(cuentasMesMap[k]);
    }
  }
  resumenCuentasMes.sort(function (a, b) {
    return b.total - a.total;
  });

  var acumuladoAhorroPorCuenta = [];
  for (var aKey in acumuladoAhorroMap) {
    if (acumuladoAhorroMap.hasOwnProperty(aKey)) {
      acumuladoAhorroPorCuenta.push(acumuladoAhorroMap[aKey]);
    }
  }
  acumuladoAhorroPorCuenta.sort(function (a, b) {
    return b.total - a.total;
  });

  return {
    movimientos: movimientos,
    ahorroMes: ahorroMes,
    apartadoTarjetaMes: apartadoTarjetaMes,
    resumenCuentasMes: resumenCuentasMes,
    acumuladoAhorroTotal: acumuladoAhorroTotal,
    acumuladoAhorroPorCuenta: acumuladoAhorroPorCuenta,
    rubrosConDetalle: rubrosConDetalle
  };
}

function computeUntrackedLegacyIncomes_(ingresos, rubrosConDetalle) {
  var list = [];
  if (ingresos.q1 > 0 && !rubrosConDetalle.q1) {
    list.push({ rubro: "1ra Quincena", valor: ingresos.q1 });
  }
  if (ingresos.q2 > 0 && !rubrosConDetalle.q2) {
    list.push({ rubro: "2da Quincena", valor: ingresos.q2 });
  }
  if (ingresos.otros > 0 && !rubrosConDetalle.otros) {
    list.push({ rubro: "Otros Ingresos", valor: ingresos.otros });
  }
  return list;
}

function normalizeRubroIngreso_(val) {
  var clean = stripAccents_(normalizeText_(val)).toLowerCase();
  if (clean === "q1" || clean === "1ra quincena") return "1ra Quincena";
  if (clean === "q2" || clean === "2da quincena") return "2da Quincena";
  if (clean === "otros" || clean === "otros ingresos") return "Otros Ingresos";
  return "";
}

function defaultDisponibilidadForCuenta_(cuenta) {
  return CUENTAS_AHORRO.indexOf(cuenta) !== -1
    ? "Ahorro / Cajita / Bolsillo"
    : "Disponible para gastar";
}

/* ============================================================================
 * UTILIDADES GENERALES
 * ========================================================================== */

/**
 * Regla crítica: escribe la fecha en columna A (col 1) y los 8 valores en D:K (cols 4..11),
 * dejando INTACTAS las columnas B y C (ARRAYFORMULA).
 */
function writeExpenseRow_(sheet, rowNumber, dateObj, quincena, medio, concepto, valor, categoria, tipo, cuotas, estado) {
  sheet.getRange(rowNumber, 1)
    .setValue(dateObj)
    .setNumberFormat("yyyy-mm-dd");

  // Evitar que Google Sheets interprete "1/3" o "1/1" como fecha en la columna J
  sheet.getRange(rowNumber, 10).setNumberFormat("@");

  sheet.getRange(rowNumber, 4, 1, 8).setValues([[
    quincena,
    medio,
    concepto,
    valor,
    categoria,
    tipo,
    String(cuotas || "1/1"),
    estado
  ]]);

  sheet.getRange(rowNumber, 7).setNumberFormat("$#,##0");
}

function readIncomeForMonth_(sheetIngresos, anio, mes) {
  var lastRowA = getLastUsedRowInColumnA_(sheetIngresos);
  if (lastRowA < 2) {
    return { q1: 0, q2: 0, otros: 0, total: 0 };
  }

  var rows = sheetIngresos.getRange(2, 1, lastRowA - 1, 5).getValues();
  for (var i = 0; i < rows.length; i++) {
    var rAnio = parseInt(rows[i][0], 10);
    var rMes = canonicalMonth_(rows[i][1]);
    if (rAnio === anio && rMes === mes) {
      var q1 = toIntegerCOP_(rows[i][2]);
      var q2 = toIntegerCOP_(rows[i][3]);
      var otros = toIntegerCOP_(rows[i][4]);
      return { q1: q1, q2: q2, otros: otros, total: q1 + q2 + otros };
    }
  }

  return { q1: 0, q2: 0, otros: 0, total: 0 };
}

function getLastUsedRowInColumnA_(sheet) {
  var maxRow = Math.max(sheet.getLastRow(), 1);
  var colA = sheet.getRange(1, 1, maxRow, 1).getValues();
  for (var i = colA.length - 1; i >= 0; i--) {
    var val = colA[i][0];
    if (val !== "" && val !== null && val !== undefined) {
      return i + 1;
    }
  }
  return 1;
}

function getRequiredSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error("No se encontró la pestaña requerida: " + name);
  }
  return sheet;
}

function isValidToken_(token) {
  return Boolean(token) && String(token).trim() === API_TOKEN;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeText_(val) {
  if (val === null || val === undefined) {
    return "";
  }
  return String(val).trim();
}

function stripAccents_(str) {
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function canonicalMonth_(mes) {
  var clean = stripAccents_(normalizeText_(mes)).toLowerCase();
  for (var i = 0; i < MESES.length; i++) {
    if (stripAccents_(MESES[i]).toLowerCase() === clean) {
      return MESES[i];
    }
  }
  return "";
}

function toIntegerCOP_(val) {
  if (typeof val === "number") {
    return Math.round(val);
  }
  var s = normalizeText_(val).replace(/[^0-9-]/g, "");
  if (!s) {
    return 0;
  }
  var n = parseInt(s, 10);
  return isNaN(n) ? 0 : n;
}

function normalizeCuotas_(rawVal, displayVal) {
  var disp = normalizeText_(displayVal);
  if (disp && /^\d+\/\d+$/.test(disp)) {
    return disp;
  }
  if (rawVal instanceof Date) {
    return rawVal.getDate() + "/" + (rawVal.getMonth() + 1);
  }
  var txt = normalizeText_(rawVal);
  return txt || "1/1";
}

function parseISODate_(isoStr) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalizeText_(isoStr));
  if (!m) {
    return null;
  }
  var year = parseInt(m[1], 10);
  var month = parseInt(m[2], 10);
  var day = parseInt(m[3], 10);
  if (month < 1 || month > 12) {
    return null;
  }
  var maxD = daysInMonth_(year, month);
  if (day < 1 || day > maxD) {
    return null;
  }
  return { year: year, month: month, day: day };
}

function formatISODate_(year, month, day) {
  return (
    String(year) +
    "-" +
    (month < 10 ? "0" + month : String(month)) +
    "-" +
    (day < 10 ? "0" + day : String(day))
  );
}

function formatCellDate_(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, "yyyy-MM-dd");
  }
  var str = normalizeText_(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  var parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz, "yyyy-MM-dd");
  }
  return str;
}

function formatCOPText_(val) {
  var n = Math.round(Number(val) || 0);
  var sign = n < 0 ? "-" : "";
  var absStr = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return sign + "$" + absStr;
}

function daysInMonth_(year, month) {
  return new Date(year, month, 0).getDate();
}

function addMonthsSafe_(year, month, day, offset) {
  var totalMonths = (year * 12 + (month - 1)) + offset;
  var targetYear = Math.floor(totalMonths / 12);
  var targetMonth = (totalMonths % 12) + 1;
  var maxD = daysInMonth_(targetYear, targetMonth);
  var targetDay = Math.min(day, maxD);
  return { year: targetYear, month: targetMonth, day: targetDay };
}
