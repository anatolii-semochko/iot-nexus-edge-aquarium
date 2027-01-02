---
title: "Agua y CO2"
description: "Los servicios que mantienen el agua - CO2, cambio de agua, abonos, filtros -, las sondas y su calibración, las pruebas manuales y el historial del agua."
order: 2
---

El agua la mantienen los **servicios**: filtración, calefacción, aireación,
cambio de agua, CO2, nutrición de las plantas, UV. Cada uno trabaja según
su horario o su sonda, sabe de qué servicios depende y se detiene solo
cuando el agua lo exige. Usted fija los objetivos; el sistema los mantiene
y le dice dónde hacen falta manos.

Todo lo que sigue está en el acuario: **Service** (ajustes, calibración) e
**History** (gráficos, pruebas, registros) - los iconos del panel del
acuario.

## Los servicios ahora

![La pestaña Control - el estado de cada servicio](screen:aq-service-control)

**Service - Control** muestra una tarjeta por servicio:

- el **icono** y la **insignia** - su valor en vivo (caudal en l/h,
  temperatura, O2, el cambio de agua de hoy «60.7 / 80 L», el pH, las dosis
  hechas);
- el **estado** en letras grandes - OK o lo que frena al servicio (aún sin
  base de pH de la mañana, un problema de suministro, una regla de
  seguridad);
- **ON** - el servicio está en uso (apagado no hace nada, sus reglas
  siguen); **AUTO** en la aireación y el CO2 - el servicio sigue a su sonda
  en lugar de a su horario.

La tarjeta **Maintenance** inicia un periodo de mantenimiento - véase
[Mantenimiento y seguridad](../maintenance/).

## CO2

El CO2 hace crecer un acuario plantado, y su exceso mata a los peces. El
sistema lo aporta según lo que muestra el agua, solo mientras las plantas
pueden usarlo, y vigila toda la línea de CO2.

- **Modos** (Service - Settings - Parameters): **caída de pH** (por
  defecto) - el objetivo es la base de la mañana menos 1,0, y la base es el
  pH medio de los 10 minutos anteriores a la ventana, una vez al día; **pH
  objetivo** con dos campos de histéresis; **CO2 en mg/l** - un pH objetivo
  calculado a partir del último test de KH; **horario** - toda la ventana.
- **La ventana** - nunca a oscuras: el periodo de luz real de la luminaria
  conectada, con márgenes antes y después (Settings - Schedules: «desde 60
  min antes de encenderse la luz hasta 60 min antes de apagarse»). El CO2
  empieza antes que la luz, así que ya está ahí cuando comienza la
  fotosíntesis. Sin luminaria - el horario.
- **La línea** - el nodo CO2 Control lee la sonda de pH con su temperatura,
  el manómetro de la botella y el contador de burbujas, y maneja la
  válvula. En una botella de gas la presión baja con lo que queda; una de
  CO2 líquido mantiene la presión de vapor mientras haya líquido, por eso
  su consumo se cuenta por las burbujas.
- **Vigilancia** - con la válvula abierta y estable, unas burbujas fuera de
  su banda dicen «ajuste el regulador»; cerrada, cualquier burbuja indica
  una válvula con fugas; la tendencia de la presión da los días que quedan,
  y una recarga se reconoce por el salto de presión.
- **Protección** - un pH por debajo de su mínimo o un O2 por debajo del suyo
  cierra la válvula (un error); opcionalmente también la falta de caudal o
  el nivel bajo; una sonda de pH averiada pasa al horario; la válvula es una
  concesión de 60 segundos que el controlador renueva mientras hace falta -
  si el controlador se pierde, la válvula se cierra; mientras se calibra la
  sonda de pH, la válvula sigue cerrada.

## Cambio de agua y abonos

![La pestaña Dosing](screen:aq-service-dosing)

**Service - Dosing**:

- **Water exchange** - **Daily exchange** como parte del volumen del
  acuario (la línea de debajo da los litros al día y la dosis: «80.0 L a day
  of 800 L - 4 doses of 20.0 L»); **Minimum supply pressure** - por debajo,
  la dosis se omite con un error; **Expected flow** - fija el límite de
  tiempo de una dosis (el doble del tiempo esperado). Los cambios pequeños y
  diarios mantienen la química estable - lo contrario de uno grande semanal;
  cada litro se mide y los cartuchos del filtro de agua nueva se cuentan (la
  lista MAINTENANCE).
- **Fertilizers** - la dosis diaria de cada canal en ml (la línea de debajo:
  cuánto dura una botella llena) y la **Pause between channels**, para que,
  por ejemplo, el Fe y el P nunca se mezclen a la vez. Una dosis por canal y
  día, antes de encenderse la luz: los abonos funcionan si están en el agua
  cuando empieza la fotosíntesis. El nivel de la botella confirma cada
  dosis; una dosis que el nivel no confirma da un error («recalibre la bomba
  o revise la manguera»).
- **Un acondicionador de agua** - un canal que pasa de **Once a day** a **By
  the fresh water** da sus ml por cada 100 L del agua que entró, después de
  cada cambio. Los litros los mide el contador de agua nueva, así que el agua
  añadida a mano también cuenta. Una dosis de menos de un segundo de bomba
  espera a la siguiente agua: diluya el producto.

Las horas vienen de **Service - Settings - Schedules** (cambio de agua - las
horas de las dosis; nutrición de las plantas - «Daily at 09:00»).

## Filtros

El acuario puede no tener filtro, tener filtros internos con sus propias
bombas, un circuito externo - o todo a la vez (**Service - Profile -
Filters**). El circuito externo tiene un filtro fijo (el biofiltro) y otros
opcionales con bypass, que entran y salen de la línea juntos, como un solo
paquete - por eso el caudal tiene dos curvas, sin el paquete y con él.

La bomba de circulación mantiene el caudal objetivo en l/h, y el sistema lee
la colmatación del biofiltro a partir de la potencia que necesita ese
caudal, frente a la curva de caudal calibrada (abajo) - así la lista
MAINTENANCE sabe cuándo hay que limpiar el biofiltro.

## Sondas y calibración

![La pestaña Calibration](screen:aq-service-calibration)

**Service - Calibration** tiene una tarjeta por cada sonda y cada
dispositivo calibrado: la **sonda** (pH, conductividad, nitrato, amonio,
oxígeno disuelto), su estado (**Calibrated** o pendiente), cuándo y quién
la calibró por última vez, y **Calibrate**. Debajo - la **Flow curve** (la
bomba de circulación y el caudalímetro), los **Bottle levels** (los sensores
de nivel de los abonos) y las **Dosing pumps** (su caudal).

Cada calibración es una tarea guiada paso a paso:

![Calibración de la sonda de pH](screen:aq-cal-ph)

- una sonda: los puntos de referencia (para el pH, 7 y 4,01), lo que hay que
  hacer a mano (sacar la sonda, enjuagarla, sumergirla en la solución); el
  sistema espera una lectura estable y la guarda. El resultado es la
  corrección - un desplazamiento con un punto, pendiente y desplazamiento con
  dos. Mientras se calibra la sonda, el proceso la ignora (el CO2 sigue
  cerrado);

![Calibración de la curva de caudal](screen:aq-cal-flow)

- la curva de caudal: la bomba se detiene hasta que el caudal se asienta,
  luego recorre de 0 a 100 % durante la **Sweep length** (3 minutos por
  defecto) y guarda el caudal en cada porcentaje - la referencia para el
  control del caudal y la colmatación del biofiltro; el **Flow meter lag**
  (4 s) desplaza las lecturas hacia la potencia de la bomba. Dos pasadas con
  los filtros limpios: solo el biofiltro y luego con el paquete opcional en
  la línea;

![Calibración de los niveles de las botellas](screen:aq-cal-levels)

- los niveles de las botellas: primero, botellas vacías; luego se añade paso a
  paso una porción fija (50 ml por defecto) - una tabla no lineal por
  botella;

![Calibración de las bombas dosificadoras](screen:aq-cal-pumps)

- las bombas dosificadoras (después de los niveles): llene de agua las
  botellas elegidas hasta el 100 % (irá al acuario); las bombas funcionan
  por impulsos (30 s, con pausas de 10 s) hasta que el sensor de nivel
  muestra cada botella vacía - el caudal son los mililitros de la botella
  entre el tiempo de bombeo.

Cuando toca una calibración, la lista MAINTENANCE muestra **Probe
calibration** y el estado de la tarjeta cambia.

## Pruebas manuales

![History - Manual Tests](screen:aq-history-tests)

El resultado de un kit de prueba se introduce desde su etiqueta MAINTENANCE
(**Manual water tests**, cuando tocan pruebas). **History - Manual Tests**
las muestra todas - quién, cuándo, la prueba, el valor -, con el último
resultado de cada prueba como insignias arriba (KH, GH, pH, NO3, NO2, NH4,
PO4, Fe).

Una prueba que tiene sonda se compara con ella: si difieren, el sistema pide
calibrar la sonda («Calibrate: pH reads 6.87, test 7.45»). El test de KH
alimenta además el modo «mg/l» del CO2.

## El historial del agua

![History - Parameters](screen:aq-history-parameters)

**History - Parameters** - los gráficos: a la izquierda los **Sensors** (las
sondas, el caudal, la colmatación del biofiltro, la presión de suministro,
la reserva de CO2, lo que queda de cartuchos y botellas) y la **Activity**
(el calentador, el compresor, el suministro de CO2, las bombas, el UV, la
dosificación de cada abono) para marcar; arriba el periodo (hoy, ayer y hoy,
una semana, un mes, tres meses, un año, personalizado). Los sensores
comparten un gráfico en porcentaje de sus rangos; las actividades van en
franjas debajo.

![History - Calibration](screen:aq-history-calibration)

**History - Calibration** - cada calibración: quién, cuándo, la sonda, los
puntos (lectura de la sonda -> referencia) y la corrección.

![History - Statistic](screen:aq-history-statistic)

**History - Statistic** - lo que ha consumido el agua hoy, este mes y este
año: el agua nueva, el CO2 (por la presión de la reserva), cada abono, la
electricidad de cada dispositivo.

Las zonas verde, amarilla y roja de cada valor se fijan en **Service -
Settings - Parameters**; lo que provoca un valor fuera de ellas - un mensaje
de qué nivel - en **Settings - Messages** (véase [Mantenimiento y
seguridad](../maintenance/)).
