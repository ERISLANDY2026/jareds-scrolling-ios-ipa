# Portero de Jared's Scrolling — despliegue (paso único del dueño)

**Qué es:** un script de Apps Script que corre con TU cuenta
(jacoberis@gmail.com) y permite que cualquier persona pueda registrarse
en la red. Sin él, el registro de un miembro nuevo falla: la carpeta de
la red es tuya, no está compartida, y la app no puede escribir en ella
con el permiso `drive.file` de otra cuenta (fallo real confirmado el
2026-11-29 con la cuenta de Jared). El portero verifica el token de
Google de quien se registra y escribe en tu Drive con tu autoridad.

**Tiempo:** unos 5 minutos, una sola vez, desde un navegador.

## Pasos exactos

1. Entra en **https://script.google.com** con la cuenta
   **jacoberis@gmail.com** (la del admin de la red).
2. Pulsa **«Nuevo proyecto»**.
3. En el editor, borra TODO el contenido del archivo `Código.gs` y pega
   el código completo de **`gatekeeper/Code.gs`** (está en el repo del
   proyecto, carpeta `gatekeeper/`, y en la carpeta del proyecto en el
   workspace: `~/workspace/jareds-scrolling/gatekeeper/Code.gs`).
4. Arriba, donde dice «Proyecto sin título», ponle el nombre:
   **Jared's Scrolling — Portero**. Guarda (icono de disquete o Ctrl+S).
5. *(Comprobación recomendada)* En el menú de funciones del editor
   elige **`setupCheck`** y pulsa **Ejecutar**. La primera vez Google te
   pedirá autorizar el acceso del script a tu Drive: acéptalo (es tu
   propio script, con tu cuenta). En «Ver → Registros» debe salir:
   *«Carpeta raíz accesible: Jared's Scrolling»* y el número de
   miembros actuales (1: tú).
6. Pulsa **Implementar → Nueva implementación**.
7. En «Tipo» elige **Aplicación web** (icono de engranaje → «Aplicación
   web»). Configura EXACTAMENTE así:
   - **Descripción:** Portero de registro v1
   - **Ejecutar como:** **Yo (jacoberis@gmail.com)**
   - **Quién tiene acceso:** **Cualquier persona**
8. Pulsa **Implementar**. Si Google pide autorizar de nuevo, acéptalo.
9. Al final aparece la **URL de la aplicación web**, con esta forma:
   `https://script.google.com/macros/s/AKfyc…/exec`
   **Cópiala entera.**
10. Abre esa URL en el navegador: debe responder un texto JSON parecido
    a `{"ok":true,"service":"jareds-scrolling-gatekeeper","version":1}`.
    Eso confirma que el portero está vivo.
11. **Envía esa URL** (al chat con el asistente). Con ella se actualiza
    el archivo público `gatekeeper.json` de la red y la app v0.3 la
    recoge sola al abrirse — **sin necesidad de otra versión de la
    app**. Desde ese momento, el registro funciona para cualquier
    cuenta.

## Si un día hay que actualizar el código del portero

No crees una implementación nueva (eso cambia la URL). Haz:
**Implementar → Gestionar implementaciones → ✏️ Editar → Versión:
Nueva versión → Implementar.** La URL queda la misma.

## Actualización v4 (v0.6 — llamadas, bloqueo y ajustes)

El código v4 añade: tokens de llamada de LiveKit, bloqueo total
entre miembros, «borrar mi cuenta», preferencias granulares de
Ajustes, anuncios del admin y la foto original de las historias.
Para activarlo:

1. Sustituye el contenido de `Code.gs` por el de esta carpeta.
2. **Script Properties de LiveKit** (solo la primera vez): en el
   editor de Apps Script → ⚙️ Configuración del proyecto →
   Propiedades de secuencia de comandos → añade tres propiedades:
   - `LIVEKIT_API_KEY` — la clave API del proyecto LiveKit
     «Jared's Scrolling».
   - `LIVEKIT_API_SECRET` — el secreto de ESA clave. **Vive solo
     aquí**: no va en la app, ni en el repo, ni en ningún documento.
   - `LIVEKIT_WS_URL` — la dirección wss del proyecto LiveKit.
3. Redespliega como **Nueva versión** (Implementar → Gestionar
   implementaciones → ✏️ Editar → Versión: Nueva versión →
   Implementar). La URL no cambia.
4. Comprueba la salud abriendo la URL del portero en el navegador:
   debe responder `"version": 4`.

Sin las propiedades de LiveKit, todo lo demás funciona igual y las
llamadas responden «aún no activadas» en la app.

## Notas honestas

- El acceso «Cualquier persona» NO deja la puerta abierta a abusos: el
  portero no hace nada sin un token de Google válido emitido para el
  cliente OAuth de ESTA app, con el correo verificado y coincidente
  con el registro que se pide. El token solo se usa para verificar la
  identidad; no se guarda.
- El portero solo hace dos cosas: registrar miembros (escribir
  `directory/members.json` y crear la carpeta del miembro) y consultar
  un registro de miembro. Nada más.
- Revocar es inmediato: en script.google.com → tu proyecto →
  Implementar → Gestionar implementaciones → Archivar. Sin portero, la
  red vuelve al comportamiento de la v0.2 (solo puede registrarse el
  dueño de la carpeta).
