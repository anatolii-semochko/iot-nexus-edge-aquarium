---
title: "El parque de acuarios"
description: "Todos sus acuarios en una pantalla: su estado, sus valores y qué hacer primero."
order: 0
---

El parque muestra todos los acuarios que usted puede ver, de este sistema y de otros. Es un componente del Panel: está
debajo de las tarjetas y se ajusta con el botón **Configurar**.

![Todos los acuarios en una pantalla](screen:aq-park)

![Un problema se explica solo: qué ha pasado y qué hacer](screen:aq-park-problem)

![En el teléfono la lista va primero](screen:aq-park-phone)

<!-- help: park -->
## El parque

Todos los acuarios que usted cuida, en una sola pantalla.

- **Ver dónde hace falta** - el rojo y el amarillo saltan a la vista, el verde puede esperar.
- **Seguir la lista** - **Qué hacer** pone primero lo más urgente.
- **Abrir un acuario** - pulse su imagen o vaya directamente al control, los ajustes o el historial.

<!-- help: park.states -->
## Las pestañas por estado

Cada pestaña deja los acuarios de un estado:

- **Problema** - algo va mal ahora y hace falta una persona.
- **Sin conexión** - un sistema remoto no responde. Sus últimos datos siguen en pantalla, en gris.
- **Atención** - funciona, pero conviene mirarlo pronto.
- **Todo bien** - no hay nada que hacer.

Las pestañas solo eligen los acuarios. **Qué hacer** siempre los abarca todos.

<!-- help: park.row -->
## La fila de un acuario

La franja de la izquierda es el estado: verde, amarillo, rojo o gris sin conexión.

La línea de abajo dice qué va mal. Si todo va bien, dice qué toca después: un trabajo o una prueba de agua.

Los botones abren el control, los ajustes y el historial.

<!-- help: park.values -->
## Los valores

- **En negrita** - lo mide una sonda, el valor es actual. Amarillo y rojo - ha salido de sus límites.
- **Con un matraz** - no hay sonda: es la última prueba de agua hecha a mano y su antigüedad. No lleva color, porque aquí nadie le ha puesto límites.
- **Un guion pálido** - ni sonda ni prueba.

Qué valores se ven se elige en **Configurar**.

<!-- help: park.todo -->
## Qué hacer

Problemas, trabajos y previsiones de todos los acuarios en una lista:

- **Urgente** - un error, o ya ha llegado el momento.
- **Pronto** - requiere atención o vence en 14 días como mucho.
- **En un mes** - el resto del plan.

**Asumir** pone la tarea a su cargo y los demás lo ven. No hace falta marcarla como hecha: al cambiar el cartucho o rellenar el fertilizante, desaparece sola.

Una previsión solo aparece cuando las mediciones de los últimos días van de verdad hacia un límite.

<!-- help: park.remote -->
## Cerca y a distancia

Una nube junto al nombre indica que el acuario funciona en otro sistema y envía sus datos por internet. Se ajusta en los
mismos formularios. Sin conexión, su cambio espera hasta que el sistema responda; el acuario sigue funcionando.

<!-- help: park.start -->
## El primer acuario

1. Añada en la página **Nodos** un nodo del tipo **Aquarium Control**.
2. Añada lo que tenga el acuario: luz, CO2, dosificación, calidad del agua.
3. Aparecerá en el parque por sí solo.

Un acuario de otro sistema se conecta en **Configurar**: dé un nombre al sistema e introduzca en él la clave que reciba.

<!-- help: aquarium -->
## Un acuario

El acuario completo: arriba, la imagen con sus instrumentos; abajo, la foto y el mantenimiento.

Pulse un instrumento para ver sus límites. Los iconos junto al nombre abren la luz, el historial y el servicio.

<!-- help: aquarium.scene -->
## La imagen

Cada instrumento está donde estaría en un acuario real. Sus zonas verde, amarilla y roja son los límites que usted ha fijado.

Pálido - este acuario no lo tiene. Las burbujas, los rayos y una bomba en marcha muestran lo que funciona ahora mismo.

<!-- help: aquarium.cabinet -->
## Mantenimiento

Lo que toca hacer, primero lo más próximo, con los días que quedan. Pulse una línea para hacerlo: anotar una prueba, registrar un cartucho cambiado, calibrar una sonda.

<!-- help: aquarium.history -->
## Historial

Lo que ha vivido el acuario: los gráficos de los valores, los mensajes, las pruebas de agua, los cambios de ajustes. Ponga dos valores en un mismo gráfico y verá cuál se movió primero.

<!-- help: aquarium.service modules/aquarium/maintenance -->
## Servicio

Todo lo que se ajusta una vez: el control y la luz, la dosificación, la calibración, los límites de los valores.

**Copia de seguridad** guarda estos ajustes con un nombre: una versión estable antes de una prueba, otra para las vacaciones. Aplíquela y el acuario funcionará como entonces.

<!-- help: light modules/aquarium/light -->
## La luz

El día de luz desde el amanecer hasta el ocaso: la curva, la potencia de ahora y cuánta llega a las plantas. El modo alterna entre el horario y su mano. La prueba rápida recorre el día entero en un minuto.
