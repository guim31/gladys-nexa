# System Nexa 2

Controle desde Gladys los enchufes, receptores empotrados y reguladores Wi-Fi
Nexa de la gama **System Nexa 2**, a través de su API local: sin cuenta Nexa,
sin nube, estados actualizados en directo.

| Modelo | Dispositivo         | En Gladys                        |
| ------ | ------------------- | -------------------------------- |
| WPR-01 | Enchufe             | Interruptor (encendido/apagado)  |
| WPO-01 | Enchufe de exterior | Interruptor (encendido/apagado)  |
| WBR-01 | Receptor empotrado  | Interruptor (encendido/apagado)  |
| WPD-01 | Enchufe regulador   | Luz (encendido/apagado y brillo) |
| WBD-01 | Regulador empotrado | Luz (encendido/apagado y brillo) |

> **Desarrollada sin el hardware: sus comentarios son bienvenidos.** Esta
> integración se construyó a partir de la documentación oficial de la API de
> Nexa y se probó contra un dispositivo simulado que responde como él (HTTP y
> WebSocket), con las respuestas registradas por la biblioteca python-sn2 que
> usa Home Assistant. Díganos cómo funciona con el suyo:
> https://github.com/guim31/gladys-nexa/issues

## Lo que necesita

- Gladys 5.1 o posterior.
- Dispositivos System Nexa 2 configurados con la aplicación Nexa Home, en la
  misma red local que Gladys (Wi-Fi 2,4 GHz).
- Un firmware reciente (0.9.5 o posterior; actualícelo en la aplicación Nexa
  Home).
- La «seguridad local reforzada» desactivada en la aplicación Nexa Home (los
  dispositivos de los usuarios de Home Assistant responden sin clave).

## Instalación

1. En Gladys, abra **Integraciones** e instale **System Nexa 2** desde la
   tienda (o **Instalar desde GitHub** con
   `https://github.com/guim31/gladys-nexa`).
2. Abra la pestaña **Descubrir**: los dispositivos de la red se encuentran
   solos (mDNS, retransmitido por Gladys). Añada los que quiera.
3. ¿No se encuentra un dispositivo (otra subred, mDNS filtrado)? Introduzca su
   dirección IP en **Direcciones IP de los dispositivos Nexa** y luego inicie
   **Buscar dispositivos Nexa**. Asígnele una dirección fija en su router.

Ajustes:

- **Direcciones IP de los dispositivos Nexa**: opcional, separadas por comas;
  `:puerto` solo si el dispositivo no escucha en el puerto 3000.
- **Intervalo de actualización de respaldo**: los estados llegan en directo,
  por un WebSocket por dispositivo añadido. Si esa conexión se cae, el
  dispositivo se lee por HTTP con esta frecuencia hasta que vuelva (10 s,
  30 s, 1 min o 5 min).
- **Idioma de los nombres de funciones**: se usa al añadir un dispositivo.

## Los dispositivos en Gladys

Cada dispositivo añadido tiene:

- **Encendido/apagado**: la salida. Un regulador vuelve a su último nivel al
  encenderlo.
- **Brillo** (solo reguladores): de 0 a 100 %. Un regulador apagado conserva
  su brillo en Gladys: usted ve el nivel al que volverá.
- **Señal Wi-Fi (dBm)**: solo lectura, actualizada cada 30 minutos; hacia -50
  es excelente, por debajo de -80 el dispositivo puede desconectarse.

El nombre del dispositivo es el que se le dio en la aplicación Nexa Home;
cámbielo en Gladys si lo desea. Una pulsación en el botón del dispositivo, un
mando de 433 MHz o la aplicación Nexa llegan a Gladys en menos de un segundo.
La insignia de cada dispositivo indica si responde (local) o no (inaccesible).

Ningún modelo System Nexa 2 mide la potencia ni la energía: no hay tal
función.

## Widget del panel

**Dispositivos Nexa**: todos los dispositivos Nexa de un vistazo, con su
estado (encendido, apagado, nivel del regulador, no responde), y un botón
**Apagar todo** (con confirmación) para cuando sale de casa o se va a dormir.

Ajustes del widget: **Dispositivos mostrados** (vacío para todos, 10 como
máximo) y **Mostrar el botón Apagar todo**.

## Escenas

### Disparadores

- **Un dispositivo Nexa deja de responder**: sin contacto con el dispositivo
  desde hace 90 segundos (desenchufado, corte de luz, Wi-Fi perdido). Filtro
  opcional por dispositivo; la variable `name` contiene su nombre.
- **Un dispositivo Nexa vuelve a responder**: el dispositivo vuelve tras dejar
  de responder.

No se dispara nada para un dispositivo que ya era inaccesible al iniciarse la
integración.

### Acciones

- **Conmutar un dispositivo Nexa**: lo apaga si está encendido y lo enciende
  si está apagado. Salida: `on`.
- **Bloquear el botón de un dispositivo Nexa**: bloquea o desbloquea el botón
  del propio dispositivo; Gladys, la aplicación y las programaciones siguen
  controlándolo. Salida: `locked`.
- **Piloto de un dispositivo Nexa**: enciende o apaga el piloto del
  dispositivo. Salida: `led_on`.

Encender, apagar o ajustar un nivel se hace con la acción de escena habitual
de Gladys sobre sus funciones.

### Ideas de escenas

- A la hora de dormir: **Piloto de un dispositivo Nexa** apagado en el
  dormitorio, encendido de nuevo por la mañana.
- Niños en casa: **Bloquear el botón de un dispositivo Nexa** del enchufe del
  radiador.
- **Un dispositivo Nexa deja de responder** en el enchufe del congelador:
  enviar un mensaje.
- Un botón Zigbee: **Conmutar un dispositivo Nexa** de la lámpara del salón.

## Solución de problemas

- **No aparece en Descubrir**: compruebe que el dispositivo está en la misma
  red que Gladys y luego introduzca su dirección IP en los ajustes.
- **«El dispositivo rechaza el control local»**: desactive la «seguridad local
  reforzada» de este dispositivo en la aplicación Nexa Home.
- **«No responde»**: el dispositivo está desenchufado, fuera del alcance del
  Wi-Fi o tiene una nueva dirección IP; la integración lo busca por mDNS cada
  10 minutos. Una dirección fija en el router lo evita.
- **Firmware que actualizar** en el informe de búsqueda: actualice el
  dispositivo en la aplicación Nexa Home.
- Registros: ponga `LOG_LEVEL=debug` en la integración para ver cada mensaje.

## Límites

- Solo red local: la nube de Nexa nunca se usa.
- Sin medida de potencia ni de energía: los dispositivos no la hacen.
- Las programaciones, los mandos de 433 MHz y los demás ajustes siguen en la
  aplicación Nexa Home.
- No se admiten los dispositivos con «seguridad local reforzada».
- Desarrollada sin el hardware (vea más arriba).

Nexa y System Nexa 2 son marcas de Nexa Trading AB. Esta integración no está
afiliada a Nexa ni respaldada por ella. Documentación de la API:
https://docs.systemnexa2.se/api/
