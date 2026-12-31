/**
 * Backend JSON para PWA de Presupuesto Personal Multi-Año (Google Sheets + Apps Script)
 *
 * INSTRUCCIONES DE DESPLIEGUE:
 * 1. Abre tu libro de Google Sheets -> Extensiones -> Apps Script.
 * 2. Pega todo este archivo en Código.gs (reemplazando el contenido anterior).
 * 3. Cambia API_TOKEN por un PIN secreto personal (ej. "mi-pin-seguro-2027").
 * 4. Clic en "Implementar" -> "Nueva implementación" -> tipo "Aplicación web".
 *    - Ejecutar como: "Yo"
 *    - Quién tiene acceso: "Cualquier usuario"
 * 5. Copia la URL terminada en /exec y configúrala junto con tu PIN en la pestaña Ajustes de la PWA.
 *
 * IMPORTANTE:
 * - Este archivo NO debe incluirse en el bundle público de Vite ni contener tu PIN real en Git.
 * - En Registro_Gastos las columnas B (Año) y C (Mes) contienen fórmulas ARRAYFORMULA en B2 y C2:
 *   este script NUNCA escribe en B ni en C.
 */

var API_TOKEN = "REEMPLAZAR-CON-TU-PIN";

var SHEET_GASTOS = "Registro_Gastos";
var SHEET_INGRESOS = "Ingresos";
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

  return {
    ok: true,
    sheetTitle: ss.getName(),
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

  // 1. Leer ingresos del año + mes
  var ingresos = readIncomeForMonth_(sheetIngresos, anio, mes);

  // 2. Leer gastos del año + mes
  var lastRowA = getLastUsedRowInColumnA_(sheetGastos);
  var movimientos = [];
  var gastosQ1 = 0;
  var gastosQ2 = 0;
  var gastosSinQuincena = 0;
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

      if (rowAnio !== anio || rowMes !== mes) {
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

      if (tipo === "Fijo") {
        fijosCargados = true;
      }

      if (quincena === "1ra Quincena") {
        gastosQ1 += valor;
      } else if (quincena === "2da Quincena") {
        gastosQ2 += valor;
      } else {
        gastosSinQuincena += valor;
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

  // Ordenar movimientos por fecha descendente (y fila descendente en empate)
  movimientos.sort(function (a, b) {
    if (a.fecha !== b.fecha) {
      return a.fecha < b.fecha ? 1 : -1;
    }
    return b.rowNumber - a.rowNumber;
  });

  var gastosTotal = gastosQ1 + gastosQ2 + gastosSinQuincena;

  return {
    ok: true,
    anio: anio,
    mes: mes,
    ingresos: ingresos,
    gastosQuincena: {
      q1: gastosQ1,
      q2: gastosQ2,
      sinQuincena: gastosSinQuincena,
      total: gastosTotal
    },
    disponible: {
      q1: ingresos.q1 - gastosQ1,
      q2: ingresos.q2 - gastosQ2,
      total: ingresos.total - gastosTotal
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
  var lastRowA = getLastUsedRowInColumnA_(sheet);
  var foundRow = -1;

  if (lastRowA >= 2) {
    var data = sheet.getRange(2, 1, lastRowA - 1, 5).getValues();
    for (var i = 0; i < data.length; i++) {
      var rAnio = parseInt(data[i][0], 10);
      var rMes = canonicalMonth_(data[i][1]);
      if (rAnio === anio && rMes === mes) {
        foundRow = i + 2;
        break;
      }
    }
  }

  var createdRow = false;
  if (foundRow === -1) {
    foundRow = Math.max(2, lastRowA + 1);
    createdRow = true;
    sheet.getRange(foundRow, 1, 1, 5).setValues([[anio, mes, 0, 0, 0]]);
    sheet.getRange(foundRow, 6).setFormula("=SUM(C" + foundRow + ":E" + foundRow + ")");
    sheet.getRange(foundRow, 1).setNumberFormat("0");
    sheet.getRange(foundRow, 3, 1, 4).setNumberFormat("$#,##0");
  }

  var currentVal = toIntegerCOP_(sheet.getRange(foundRow, targetCol).getValue());
  var newVal = (modo === "sumar") ? (currentVal + valor) : valor;

  sheet.getRange(foundRow, targetCol).setValue(newVal).setNumberFormat("$#,##0");

  // Asegurar que la columna F mantenga la fórmula de suma
  var formulaF = sheet.getRange(foundRow, 6).getFormula();
  if (!formulaF) {
    sheet.getRange(foundRow, 6).setFormula("=SUM(C" + foundRow + ":E" + foundRow + ")").setNumberFormat("$#,##0");
  }

  var updatedValues = sheet.getRange(foundRow, 3, 1, 3).getValues()[0];
  var q1 = toIntegerCOP_(updatedValues[0]);
  var q2 = toIntegerCOP_(updatedValues[1]);
  var otros = toIntegerCOP_(updatedValues[2]);

  return {
    ok: true,
    anio: anio,
    mes: mes,
    rowNumber: foundRow,
    createdRow: createdRow,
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

  // 1. Localizar dinámicamente la tabla Plantilla de Gastos Fijos Mensuales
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

  // 2. Detectar conceptos fijos ya existentes en ese año + mes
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

  // 3. Insertar solo los gastos fijos que no existan aún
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
 * UTILIDADES INTERNAS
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
