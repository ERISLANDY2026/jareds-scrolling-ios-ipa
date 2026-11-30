# Jared's Scrolling — Especificación del producto

Red social pequeña para amigos cercanos. App iOS (IPA sin firmar) con
núcleo web en carcasa WKWebView; el «servidor» es la cuenta de **Google
Drive del administrador**. Este documento es la especificación completa
del producto: recoge las **84 decisiones** del dueño (Batería 1: 9 +
añadidos · Batería 2: 55 · Batería 3: 20), la arquitectura, el modelo de
datos y las reglas. Qué parte está ya aplicada en el esqueleto v0.1 y
qué parte es hoja de ruta v1 se detalla en `INFORME-ESQUELETO.md`.

## 1. Decisiones de producto

### Batería 1 — la base (9 + añadidos)

1. **Nombre:** «Jared's Scrolling».
2. **Acceso:** registro **abierto** a cualquiera con cuenta Gmail. Sin
   página de login propia: un único botón **«Entrar con Google»** y la
   sesión queda guardada (las siguientes veces abre directo en el
   feed). Dentro, cada quien elige a sus amigos con **solicitudes de
   amistad**.
3. **Publicaciones:** fotos y texto. **REVERTIDO por el dueño el
   2026-11-30 (v0.8):** la app es compatible con videos en TRES
   superficies — mensajes privados (adjunto), publicaciones (medio
   junto a fotos y texto) y la sección de **Reels** (feed vertical;
   los reels son públicos para todos los miembros de la plataforma),
   con editor de reels nativo en el dispositivo. El contenido de
   cada miembro vive en SU PROPIO Google Drive desde la v0.8.
4. **Interacciones:** likes, comentarios y reacciones con emoji.
5. **Perfil:** nombre, foto de perfil y una frase corta — y **página de
   perfil personal por usuario** con su muro, su lista de amigos y sus
   álbumes. El perfil de un amigo se visita desde el feed, el buscador
   y la lista de amigos.
6. **Mensajes:** privados entre amigos.
7. **Administración:** el dueño (jacoberis@gmail.com) es el admin
   general: la app reconoce esa cuenta; puede borrar cualquier
   publicación y expulsar miembros.
8. **Estilo:** oscuro elegante (identidad propia, no la de Capitol).
9. **Idioma:** bilingüe español/inglés (idioma del aparato por defecto
   + selector dentro de la app; todos los textos en ambos).
10. **Buscador de personas** dentro de la red → perfil → solicitud.
11. **Álbumes de fotos por usuario** (crear, subir, ver en perfiles;
    portada elegida). Publicar puede tomar la foto de un álbum o una
    nueva.
12. **Privacidad por usuario:** qué ven los NO amigos (publicaciones,
    álbumes, lista de amigos, quién puede enviar solicitudes); lo
    básico del perfil (nombre, foto, frase) siempre visible en la red
    para que el buscador funcione.

### Batería 2 — 55 decisiones

**A. Cuenta y acceso**
1. Registro con **nombre, apellido, fecha de nacimiento, el correo de
   Gmail y foto de perfil** (obligatoria al registrarse, nº 6).
2. **Sin restricción de edad** (la fecha se pide, no bloquea).
3. **@usuario único** por persona, además del nombre visible.
4. Se puede **eliminar la propia cuenta con TODOS sus datos**.
5. La misma cuenta puede estar abierta en **varios teléfonos**.
6. Foto de perfil **obligatoria al registrarse**.

**B. Feed y publicaciones**
7. Feed **cronológico**: lo último primero, sin algoritmo.
8. **Hasta 4 fotos** por publicación.
9. Se puede publicar **solo texto**, sin foto.
10. Texto **máximo 500 caracteres**.
11. Las publicaciones **se pueden editar** tras publicadas.
12. **Hashtags y menciones** con @ en las publicaciones.
13. **Compartir** en mi muro: sí, **solo si la privacidad del autor lo
    permite** (un compartido nunca amplía la audiencia autorizada).
14. Al publicar fotos: **edición básica (recortar, girar) y filtros**.
15. **Enlaces tocables** en las publicaciones.

**C. Álbumes**
16. **Máximo 20 álbumes** por usuario.
17. **Máximo 500 fotos** por álbum.
18. Privacidad **por álbum Y por foto** (el ajuste global del perfil es
    el valor por defecto; cada álbum/foto puede tener el suyo).
19. Álbumes compartidos: **no** — solo el dueño añade fotos.
20. Portada del álbum: **la elige el dueño**.

**D. Amigos y solicitudes**
21. Amigos **sin límite**.
22. **Sugerencias** de amigos por amigos en común («quizás conozcas»).
23. **Bloquear**: el bloqueado no te ve ni te puede contactar.
24. En un perfil se ven los **amigos en común** con el visitante.
25. Las solicitudes **caducan a los 30 días** sin respuesta.
26. Cada quien puede ver **quién visitó su perfil**.

**E. Mensajes privados**
27. Mensajes de **texto, fotos y audio** (notas de voz, nº 31).
28. **Chats en grupo** además de los 1:1.
29. Borrar un mensaje enviado: **para todos, solo en los primeros 10
    minutos**; después queda fijo.
30. **Confirmación de lectura** («visto»).
31. Mensajes de voz: sí (en la nº 27).
32. **Reacciones con emoji** también en los mensajes.

**F. Avisos dentro de la app**
33. Centro de avisos de **todo**: solicitudes, likes, comentarios,
    mensajes.
34. **Contadores** de sin leer en los iconos de las secciones.
35. **Aviso cuando un amigo publica** algo nuevo.

**G. Privacidad y seguridad**
36. La visibilidad del **correo la decide cada usuario** (nadie /
    amigos / todos), no es regla fija.
37. Buscador por **nombre, @usuario y correo exacto**.
38. Descargar fotos de otros: sí, **solo si la privacidad del autor lo
    permite** (la misma regla que compartir, nº 13).
39. **Reportar** una publicación o una persona al admin.
40. Apertura de la app **sin bloqueo** (sin PIN ni Face ID).
41. **Ni el admin puede leer los mensajes privados de otros** —
    privados de verdad, por diseño.

**H. Moderación y reglas**
42. **Normas de la red escritas** dentro de la app.
43. **Filtro automático de palabras prohibidas**: la lista la elige
    Muse **basada en estudios** (lexicones de moderación ES/EN).
44. Al expulsar a alguien, **se borra TODO su contenido** de la red.
45. El admin puede **fijar anuncios** para toda la red.
46. **Insignia «Admin» visible** en su perfil — y **cualquiera puede
    contactar al admin aunque no sea su amigo** (canal directo,
    excepción a la regla de mensajes solo entre amigos).

**I. Apariencia**
47. Acento **VIOLETA eléctrico** (con degradado sutil a azul en los
    botones principales).
48. Logo: **la «J»** de Jared.
49. Perfil con **foto de portada Y foto de perfil**.
50. Tema **oscuro y claro a elección** (oscuro de fábrica).
51. El feed **siempre abre en lo más reciente** (no guarda posición;
    coherente con la nº 7).

**J. Datos y futuro**
52. Fotos en **calidad original**, sin compresión.
53. Cada quien puede **exportar/descargar todo su contenido**.
54. **Historias** que desaparecen a las **24 horas**.
55. Plataformas: **SOLO iPhone** (sin versión Android).

### Batería 3 — 20 decisiones más

1. Comentarios **con respuestas en hilo** (modelo con comentario
   padre), como Facebook.
2. Se puede **comentar con una foto**.
3. Comentar: **solo los amigos del autor** (un no-amigo puede ver la
   publicación si la privacidad lo permite, pero no comentar).
4. **Etiquetar amigos en fotos: sí, con aprobación** del etiquetado
   antes de que se vea.
5. **Ubicación** en las publicaciones.
6. **Encuestas** en las publicaciones.
7. **Guardar publicaciones en favoritos** para verlas después.
8. **Fijar una publicación** arriba del perfil propio.
9. **Archivar** publicaciones (ocultar sin borrar, recuperables).
10. **Silenciar** a un amigo sin eliminarlo (no ves lo suyo; él no lo
    sabe).
11. **Sin lista de «mejores amigos»**: todos los amigos son iguales.
12. Historias: **solo las ven los amigos**.
13. **Responder a una historia** con un mensaje privado.
14. **Aviso de cumpleaños** de los amigos.
15. **Eventos**: crear eventos e invitar amigos dentro de la red.
16. **Sin grupos con muro**: bastan los chats en grupo (B2 nº 28).
17. **Llamadas de voz y video** entre amigos: SÍ — pero es la única
    función que **NO puede correr sobre Google Drive** (Drive guarda
    archivos; una llamada en vivo necesita un servicio en tiempo real
    aparte). Queda como **fase posterior FUERA de la arquitectura
    Drive**, con su propio servicio; no se promete sobre la actual.
18. **GIFs y stickers** en mensajes y comentarios.
19. «En línea» y última conexión: **cada quien lo elige** en su
    privacidad.
20. **Enlace de invitación** para traer a quien aún no tiene la app.

## 2. Arquitectura

```
┌────────────────────────────────────────────────────────────┐
│ iPhone                                                     │
│  Carcasa Swift (WKWebView)  ── carga ──►  Núcleo web       │
│                                            index.html      │
│                                            config.js       │
│                                            i18n.js (ES/EN) │
│                                            app.js (vistas) │
│                                            drive.js        │
│                                              DriveAdapter  │
│                                       ┌───────┴────────┐   │
│                                  MockDrive      GoogleDrive│
│                                (demo, local)     Adapter     │
└──────────────────────────────────────────────────┬─────────┘
                                                   │ Drive API v3
                                        ┌──────────▼─────────┐
                                        │ Google Drive del   │
                                        │ administrador:     │
                                        │ carpeta raíz de    │
                                        │ la red (compartida)│
                                        └────────────────────┘
```

- **DriveAdapter** es la única puerta de datos de la app:
  - `MockDrive`: datos de demostración en el propio aparato
    (localStorage), con 6 miembros de ejemplo, publicaciones,
    solicitudes, mensajes, álbumes, historias y privacidad completa.
    La interfaz muestra la insignia «DEMOSTRACIÓN». Se activa solo si
    falta la configuración o si se fuerza con
    `window.JS_FORCE_DEMO = true` (pruebas automáticas).
  - `GoogleDriveAdapter`: código contra la **Drive API v3**. Desde el
    2026-11-29 la configuración real está cargada (`web/config.js`:
    proyecto `jareds-scrolling`, cliente OAuth iOS y carpeta raíz —
    detalle en `CONFIG-GOOGLE.md`), así que **la app arranca con este
    adaptador activo**. Trae primitivas reales (buscar hijos, leer y
    escribir JSON) y el resto de métodos como esqueleto tipado que
    rechaza con `GOOGLE_ADAPTER_PENDING` hasta completar la
    orquestación multi-archivo. El token lo aportará el flujo «Entrar
    con Google» (Google Identity Services); sin token, los métodos
    devuelven `GOOGLE_AUTH_PENDING`. No hay credenciales en el código.
- **Sesión:** el correo verificado de Google identifica al miembro; la
  app guarda la sesión y abre directo en el feed.
- **⚠️ Consentimiento OAuth en «Testing»:** mientras la pantalla de
  consentimiento siga en estado Testing, **solo los correos añadidos
  como usuarios de prueba (máx. 100) pueden entrar**; cada amigo nuevo
  hay que añadirlo en la consola hasta publicar/verificar la app de
  OAuth. Hoy está añadido jacoberis@gmail.com.

## 3. Modelo de datos en Drive

Carpeta raíz de la red (propiedad del administrador, compartida con los
miembros). Nadie sobrescribe el archivo de otro: cada miembro escribe
solo en su espacio; el directorio y las solicitudes viven en la zona
común porque son, por naturaleza, de todos.

```
<NETWORK_ROOT_FOLDER_ID>/                 (carpeta raíz de la red)
  network.json                            nombre, admin, fecha de creación
  directory/
    members.json                          directorio: por correo → {nombre,
                                          apellido, @usuario, nacimiento,
                                          foto, frase, carpeta, estado,
                                          privacidad}
    requests/<requestId>.json             {from, to, status, ts} — las
                                          pendientes caducan a los 30 días
  members/<miembro>/
    profile.json                          {nombre, apellido, @usuario,
                                          nacimiento, frase, foto,
                                          portada, privacidad}
    friends.json                          correos de amigos aceptados
    posts/<postId>/
      post.json                           {texto (≤500), ubicación, ts,
                                          fotos[] (≤4), likes[],
                                          reacciones{},
                                          comentarios[{id, autor, texto,
                                          foto, parentId, ts}], edited}
      photo-1.jpg … photo-4.jpg           (las fotos de la publicación)
    albums/<albumId>/
      album.json                          {nombre, portada, privacidad
                                          (propia o heredada)}
      <foto>.jpg + <foto>.json            la foto y su privacidad propia
    stories/<storyId>.json + foto         desaparecen a las 24 h
    messages/<otroMiembro>/<msgId>.json   {from, to, texto, foto, ts}
```

- **El feed** de un miembro = sus publicaciones + las de sus **amigos**,
  en orden **cronológico inverso** (la app las reúne leyendo la carpeta
  `posts/` de cada amigo). El administrador ve todas las publicaciones
  en su **panel de admin**, que es donde ejerce la moderación.
- **Álbum = carpeta** dentro del espacio del miembro (máx. 20 álbumes,
  máx. 500 fotos); la portada es la que el dueño elija.
- **Amistad:** solicitud en `directory/requests/`; al aceptarse, cada
  uno anota al otro en su `friends.json`.
- **Mensajes:** cada mensaje es un archivo pequeño en la carpeta de
  conversación del emisor; la app lee las dos direcciones. Los
  mensajes privados son **inaccesibles para el admin** por diseño
  (B2 nº 41): su panel no tiene ninguna vía de lectura.
- **Historias:** archivos con `ts`; la app solo muestra las de las
  últimas 24 h, de amigos (y las propias).
- El mock reproduce este mismo modelo en un único estado JSON local
  para que la migración al adaptador real sea de transporte, no de
  lógica.

## 4. Privacidad

Cada usuario controla qué ven de su perfil **los que no son sus
amigos**. Los ajustes se guardan en **su** configuración (en Drive
real: dentro de su `profile.json`; en el mock: en su perfil).

| Ajuste | Valores | Por defecto |
|---|---|---|
| Quién ve mis publicaciones | Amigos · Todos en la red | Amigos |
| Quién ve mis álbumes | Amigos · Todos en la red | Amigos |
| Quién ve mi lista de amigos | Amigos · Todos en la red · Solo yo | Amigos |
| Quién puede enviarme solicitudes | Todos · Nadie (pausar) | Todos |
| Quién ve mi correo (B2 nº 36) | Nadie · Amigos · Todos en la red | Amigos |
| Privacidad **por álbum** (B2 nº 18) | Del perfil · Amigos · Todos | Del perfil |
| Privacidad **por foto** (B2 nº 18) | Del álbum · Amigos · Todos | Del álbum |

Reglas de aplicación (las hace cumplir la capa de datos, no solo la
pantalla):

- Lo básico del perfil (nombre, foto, frase, @usuario) **siempre** es
  visible en la red: es lo que hace funcionar el buscador.
- Un **no-amigo** que visita un perfil con una sección en «Amigos» ve
  un **candado** («🔒 Solo amigos») en esa sección; un **amigo** lo ve
  todo, salvo la lista de amigos en «Solo yo». La privacidad por álbum
  y por foto se aplica igual: un álbum en «Todos» se ve aunque el
  ajuste global esté en «Amigos», y una foto en «Amigos» dentro de ese
  álbum queda oculta para el no-amigo.
- Con solicitudes en «Nadie», el perfil muestra «No acepta solicitudes
  por ahora» y la capa de datos rechaza la solicitud
  (`REQUESTS_PAUSED`).
- **Comentar es solo para amigos del autor** (B3 nº 3), aunque la
  publicación sea visible para la red: la capa de datos rechaza el
  comentario de un no-amigo (`COMMENT_NOT_ALLOWED`).
- El **feed no cambia** con los ajustes de perfil: sigue mostrando
  solo publicaciones de amigos (y las propias). La privacidad gobierna
  la visita al perfil. **Compartir y descargar** (B2 nº 13/38) nunca
  amplían la audiencia que el autor autorizó.
- El **administrador** lo ve todo siempre (moderación), y el dueño se
  ve todo a sí mismo — excepto los mensajes privados ajenos, que ni el
  admin puede leer (B2 nº 41).
- **Honestidad técnica:** en Drive real, la carpeta raíz se comparte a
  nivel de carpeta con los miembros; la privacidad fina entre miembros
  la aplica la app (la capa de datos), no los permisos de Google. La
  semántica exacta de compartidos al conectar la cuenta real es un
  pendiente declarado (§6).

## 5. Pantallas

1. **Acceso:** logo «J» violeta y nombre, botón «Entrar con Google»,
   «Crear cuenta» (registro: nombre, apellido, nacimiento, Gmail,
   @usuario único, foto obligatoria), selector de idioma. En demo:
   elegir una identidad de ejemplo (incluida la del administrador).
2. **Feed:** historias arriba (amigos + la propia), publicaciones de
   amigos en orden cronológico (fotos —hasta 4—, texto —hasta 500,
   con #hashtags, @menciones y enlaces—, ubicación, autor, hora),
   like, reacciones, comentarios **con hilo y con foto** (solo amigos
   del autor), editar las propias, actualizar.
3. **Publicar:** fotos nuevas o desde un álbum (hasta 4), texto con
   contador /500, ubicación opcional.
4. **Amigos:** buscador de personas, solicitudes recibidas
   (aceptar/rechazar), lista de amigos.
5. **Buscador** (lupa en la cabecera): por nombre, @usuario o correo
   exacto → perfil → solicitud.
6. **Mensajes:** canal directo al admin (para cualquiera) +
   conversaciones con amigos + chat 1:1.
7. **Perfil propio:** foto/nombre/@usuario/frase (editable), mi muro,
   mis amigos, mis álbumes (+ crear, máx. 20), ajustes (idioma, tema
   oscuro/claro, privacidad, cerrar sesión).
8. **Perfil ajeno:** cabecera con insignia de Admin si aplica +
   acción según relación (añadir / enviada / aceptar / mensaje /
   contactar al admin) + muro, álbumes y amigos con la privacidad
   aplicada (candados).
9. **Álbum:** fotos; el dueño añade fotos, elige portada y ajusta la
   privacidad del álbum y de cada foto.
10. **Admin** (solo jacoberis@gmail.com): miembros de la red
    (expulsar = borrar su cuenta y todo su contenido) y todas las
    publicaciones (borrar cualquiera).

## 6. Pendientes honestos (fuera del esqueleto v0.1)

- **Inicio de sesión real con Google:** la configuración ya está hecha
  (ver `CONFIG-GOOGLE.md`); falta confirmar el sign-in en el iPhone
  del dueño con su cuenta de prueba y completar la orquestación
  multi-archivo del `GoogleDriveAdapter`. Mientras el consentimiento
  esté en «Testing», cada amigo debe añadirse como usuario de prueba
  (máx. 100).
- **Semántica real de compartidos de Drive:** permisos exactos de la
  carpeta raíz, qué ve cada miembro fuera de la app, y cómo se retira
  el acceso a un expulsado (quitar del directorio + dejar de
  compartir + borrar su carpeta).
- **Hoja de ruta v1** (decidido, no aplicado en el esqueleto): filtro
  de palabras basado en estudios, exportar contenido, visitas al
  perfil, caducidad de solicitudes a 30 días, borrar mensajes en los
  primeros 10 min, bloquear, sugerencias por amigos en común, amigos
  en común en el perfil, chats en grupo, mensajes con foto y voz,
  «visto», reacciones en mensajes, centro de avisos con contadores y
  aviso de publicación de amigo, descargar fotos según privacidad,
  compartir según privacidad, reportar al admin, normas de la red en
  la app, anuncios del admin, foto de portada de perfil, edición y
  filtros de fotos al publicar, eliminar la propia cuenta, etiquetas
  con aprobación, encuestas, favoritos,
  fijar y archivar publicaciones, silenciar, aviso de cumpleaños,
  eventos, GIFs y stickers, presencia («en línea») a elección, enlace
  de invitación. El detalle está en `INFORME-ESQUELETO.md`.
- **Llamadas de voz/video (B3 nº 17): fase posterior FUERA de Drive.**
  Necesitan un servicio en tiempo real aparte (señalización + WebRTC);
  no se prometen sobre la arquitectura actual.
- **Sin notificaciones push:** este diseño no tiene servidor de push;
  los avisos (B2 §F) son un centro dentro de la app en la v1.
- **Calidad original de fotos (B2 nº 52):** en el DEMO las fotos se
  reducen para que quepan en el almacenamiento local del aparato; en
  la red real se guardan en Drive en calidad original.
- **Escala:** pensado para un círculo cercano; el feed se arma leyendo
  las carpetas de los amigos, sin índices ni caché de servidor.
- **Render en WKWebView real y firma:** el IPA es sin firmar (lo firma
  el dueño); la prueba en su iPhone es el siguiente paso tras el
  esqueleto.
