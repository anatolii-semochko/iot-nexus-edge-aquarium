---
title: "Mantenimiento y seguridad"
description: "Qué toca y cuándo, los periodos de mantenimiento, las reglas de seguridad y las dependencias de los servicios, los mensajes, los registros, las fotos y las copias de seguridad."
order: 3
---

El sistema le dice al propietario qué necesita manos y cuándo - y hace que
el propio trabajo sea seguro: un periodo de mantenimiento permite apagar lo
que el trabajo exige y al final lo devuelve todo a su sitio. La seguridad
no está repartida por los módulos: una sola tabla decide qué hace cada
condición medida con cada servicio, sea cual sea su horario.

## La lista MAINTENANCE

![La lista MAINTENANCE en el panel del acuario](screen:aq-maintenance-list)

En el panel del acuario (el Panel), bajo su nombre: lo que toca, lo más
próximo arriba. Cada línea dice qué, un detalle (cuánto queda, cómo se
hace) y los días que faltan: verde - a tiempo, ámbar - hoy o pronto, rojo -
vencido o sin configurar. La lista cuenta:

- los **consumibles** - los cartuchos del filtro de agua (litros que
  quedan), la botella de CO2 (por su presión o por las burbujas), la lámpara
  UV (horas), cada botella de abono (ml que quedan con su dosis diaria);
- la **limpieza del biofiltro** - cuándo su colmatación (según la curva de
  caudal) llegará al límite;
- las **pruebas manuales del agua** y las **calibraciones de sondas** que
  tocan;
- el próximo **cambio de agua** (uno automático - su volumen y sus dosis).

![Una ventana de mantenimiento - un cartucho del filtro](screen:aq-maintenance-popup)

Un clic en una línea abre lo que necesita: un cartucho o la lámpara UV -
cuánto queda, los días, la capacidad del nuevo (rellenada con la del
anterior) y **Replaced**; las pruebas manuales - la introducción de una
prueba; la calibración de una sonda - su tarea guiada; el biofiltro -
**Filter cleaned** y, si se quiere, la curva de caudal; la botella de CO2 y
las de abono - su estado (una recarga se reconoce sola, por la subida de la
presión o del nivel). El registro pasa al historial con el nombre de la
persona.

## Un periodo de mantenimiento

La tarjeta **Maintenance** en **Service - Control** (véase [Agua y
CO2](../water/)):

1. **Save state** - el estado normal: cada servicio encendido o apagado, el
   AUTO de la aireación y del CO2, los dispositivos apagados en Service -
   Devices. Primero, una sola vez; hasta entonces la tarjeta dice «Not
   saved».
2. Elija la duración (de 15 minutos a 4 horas) y **Start** - en la tarjeta
   corre una cuenta atrás. Apague lo que el trabajo necesite (en las
   tarjetas, en Devices); durante el periodo solo llegan los mensajes
   críticos.
3. Cuando termina la cuenta atrás, el estado normal vuelve solo («the
   services' normal state restored»); **Restore** termina el periodo antes.

## Reglas de seguridad

![Service - System - Safety](screen:aq-service-system)

**Service - System - Safety** - una tabla: una fila por **condición**, una
columna por **servicio**; en la celda, lo que la condición hace con el
servicio:

- **Nivel de agua bajo** - el interruptor de nivel bajo está seco: la bomba
  podría girar en seco y el calentador quedar fuera del agua - la
  filtración, la calefacción, el cambio de agua, el CO2, la nutrición de las
  plantas y el UV se **detienen**;
- **Desbordamiento** - el interruptor de nivel alto está mojado: no entra más agua
  nueva;
- **Agua en el suelo** - el sensor de fugas bajo el mueble está mojado: no
  entra más agua nueva y llega un error. La bomba también se detiene si lo
  activa aquí: un filtro externo pierde agua mientras ella funciona, pero sin
  corriente sus bacterias mueren en pocas horas. La fila aparece cuando el
  nodo base tiene el sensor (papel `leak`);
- **Sin caudal de circulación** - por debajo del umbral (l/h): un calentador de
  paso o un reactor de CO2 sin agua - la calefacción y el CO2 se detienen;
- **O2 críticamente bajo** (por debajo del %) - la seguridad de los peces: la
  aireación se **fuerza a encendida**, sea cual sea su modo u horario;
- **O2 bajo para el CO2**, **pH demasiado bajo** - el CO2 se detiene;
- **Sobrecalentamiento** - el agua está más caliente que el punto de apagado del
  calentador en más grados de los fijados (un relé pegado, una habitación
  caliente): un **error**;
- **Sensor de temperatura del agua averiado** - sin lectura: el calentador sigue
  apagado.

Los umbrales están en la fila; un interruptor en una celda apaga esa regla
para ese servicio - solo para equipos que no la necesitan (por ejemplo, un
calentador de inmersión y la falta de caudal).

![Service - System - Parents](screen:aq-system-parents)

**Service - System - Parents** - las dependencias de los servicios: un
servicio solo funciona mientras funcionan los marcados en su fila. La
calefacción necesita la filtración (el calentador está en el circuito); el
CO2, la luz y la filtración; la nutrición de las plantas y el UV, la
filtración.

## Mensajes

![Service - Settings - Messages](screen:aq-settings-messages)

**Service - Settings - Messages** - qué mensaje da cada suceso: para cada
**valor** (fuera de su zona amarilla o roja de Parameters) y cada **regla de
seguridad**, el nivel del **aviso** y del **error** - «Level 1 - silent»,
otros más sonoros o ningún mensaje. Lo que hace un nivel - el sonido, los
LED y el zumbador del nodo del operador, las horas de silencio - y quién lo
recibe lo fijan los **Ajustes - Niveles de mensajes** y **Grupos de
mensajes** del sistema.

## Registros y cambios

![Service - Settings - Logs](screen:aq-settings-logs)

**Service - Settings - Logs** - qué se registra de cada valor: **Record**
(sí o no), el **Period** en el que se promedia un registro, la **Deadband**
(un cambio menor no es un registro nuevo), **At least every** (un registro
aunque no haya cambios) y **Expires after** (cuánto lo guarda el historial).

![History - Logs](screen:aq-history-logs)

**History - Logs** - los mensajes del acuario: todos o solo mensajes, avisos
o errores; nuevos o todos; uno de los procesos del acuario o todos; una
búsqueda por texto. **Read** marca un mensaje como leído para usted.

![History - Changes](screen:aq-history-changes)

**History - Changes** - cada cambio: cuándo, quién (una persona, un proceso
en su nombre, la IA), en qué proceso y qué - una acción (una recarga, un
paso de calibración) o un ajuste.

## Fotos

![La galería de fotos](screen:aq-photos)

Un clic en la foto del acuario (el mueble en el Panel) abre su galería:
búsqueda por nombre, el origen (subidas, cámara), **Add photo**; una fila
por foto - la miniatura (un clic - a pantalla completa, con zoom), el
nombre, cuándo, quién; **eliminar** y **desplegar** (la foto más grande, su
nombre para editar, el archivo, el tamaño y su análisis por IA). El mueble
muestra la foto más reciente.

## Copia de seguridad

![Service - Backup](screen:aq-service-backup)

**Service - Backup** - la configuración del acuario: los ajustes de sus
procesos (control, CO2, dosificación, calidad del agua, luz) y su perfil.
**Save current** la guarda con el nombre del campo; **Upload file** trae una
copia descargada antes de otro acuario; cada copia guardada se puede
descargar, aplicar o eliminar. Las calibraciones y el historial no están en
la copia - pertenecen a las sondas y a los días de este acuario.
