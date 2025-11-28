import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import 'dotenv/config';

// --- Configuración ---
const TOKEN = process.env.BOT_TOKEN;
const CLIENT_ID = "1407067418999914597";
const GUILD_ID = "1404800734368759838";

// --- Definir comandos slash ---
const commands = [
  new SlashCommandBuilder()
    .setName("sancionar")
    .setDescription("Aplica una sanción a un empleado.")
    .addUserOption(opt =>
      opt.setName("usuario")
        .setDescription("Empleado sancionado")
        .setRequired(true))
    .addStringOption(opt =>
      opt.setName("motivo")
        .setDescription("Motivo de la sanción")
        .setRequired(true))
    .addStringOption(opt =>
      opt.setName("nivel")
        .setDescription("Gravedad de la sanción")
        .addChoices(
          { name: "🟢 Leve", value: "🟢 Leve" },
          { name: "🟠 Grave", value: "🟠 Grave" },
          { name: "🔴 Muy grave", value: "🔴 Muy grave" }
        )
    ),

  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Muestra el ping del bot"),

  new SlashCommandBuilder()
    .setName("cerrarnegocio")
    .setDescription("Despedida a todos los empleados y cierra el negocio con aviso")
    .addChannelOption(opt =>
      opt.setName("canal")
        .setDescription("Canal donde publicar el anuncio")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("empleo")
    .setDescription("Gestiona empleos de la empresa (contrato, ascenso, despido, prácticas)")
    .addStringOption(opt =>
      opt.setName("accion")
        .setDescription("Acción a realizar")
        .setRequired(true)
        .addChoices(
          { name: "Contrato", value: "contrato" },
          { name: "Ascenso", value: "ascenso" },
          { name: "Descenso", value: "descenso" },
          { name: "Despido", value: "despido" },
          { name: "Reserva", value: "reserva" }
        )
    )
    .addStringOption(opt =>
      opt.setName("cargo")
        .setDescription("Cargo asignado")
        .setRequired(true)
        .addChoices(
          { name: "Encargado", value: "encargado" },
          { name: "Empleado", value: "empleado" },
          { name: "Prácticas", value: "practicas" },
          { name: "Reserva", value: "reserva" }
        )
    )
    .addUserOption(opt =>
      opt.setName("usuario")
        .setDescription("Usuario al que aplicar la acción")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("factura")
    .setDescription("Emite una factura a un cliente")
    .addStringOption(opt =>
      opt.setName("codigo")
        .setDescription("Código de la factura")
        .setRequired(true)
    )
    .addUserOption(opt =>
      opt.setName("cliente")
        .setDescription("Cliente que recibe la factura")
        .setRequired(true)
    )
].map(cmd => cmd.toJSON());

// Registrar comandos en Discord
const rest = new REST({ version: "10" }).setToken(TOKEN);
await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });

// --- CLIENTE ---
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
});

// --- EVENTOS ---
client.once("ready", () => {
  console.log(`🤖 Bot iniciado como ${client.user.tag}`);
});

client.on("interactionCreate", async (interaction) => {
  // Roles y permisos usados por varios comandos
  const PERMISO_ROL = "1404820808898969620";
  const ROLES_TRABAJADORES = {
    encargado: "1420054071469150268",
    empleado: "1420054160539123814",
    practicas: "1420054280571981844",
    reserva: "1420839581229514822",
  };
  const ROL_GENERAL = "1404899066822791320";
  const CANAL_LOGS_ADMIN = "1404800735702417510"; // Canal de administración para logs

  // Manejo de interacciones de botones para el flujo de "cerrarnegocio"
  if (interaction.isButton()) {
    const parts = interaction.customId ? interaction.customId.split(":" ) : [];
    const prefix = parts[0];
    const action = parts[1];
    const authorId = parts[2];

    if (prefix !== "cerrarnegocio") return;

    if (interaction.user.id !== authorId) {
      await interaction.reply({ content: "❌ Solo quien ejecutó el comando puede usar estos botones.", ephemeral: true });
      return;
    }

    // No deferReply: we'll use interaction.update() to edit the original message (disable buttons)

    // Builder reutilizable para el embed de cierre (se usa tanto en test como en confirm)
    const buildClosureEmbed = (recipientId, issuerId, channelId) => {
      const description = recipientId
        ? `Hola <@${recipientId}>,\n\nLamentamos informarte que **Tropical Heights** ha cerrado y, por ello, tu contrato con nosotros ha finalizado.\nGracias por tu trabajo y dedicación.`
        : `Lamentamos informar que **Tropical Heights** ha cerrado y, por ello, se ha decidido prescindir de la plantilla.`;

      const embed = new EmbedBuilder()
        .setTitle("🧾 Notificación de cierre - Tropical Heights")
        .setDescription(description)
        .addFields(
          { name: "Emitida por", value: `<@${issuerId}>`, inline: true }
        )
        .setColor(0xFF0000)
        .setThumbnail("https://cdn.discordapp.com/emojis/1094640745850847232.webp?size=96&quality=lossless")
        .setFooter({ text: "Tropical Heights • Recursos Humanos", iconURL: interaction.client.user.displayAvatarURL() })
        .setTimestamp();

      return embed;
    };

    if (action === "test") {
      // Test: simula el cierre con el autor solamente: le quita los roles que tenga, le envía el MD,
      // y se los vuelve a poner. Al final informa si todo funcionó.
      const rolesToRemove = Object.values(ROLES_TRABAJADORES).concat([ROL_GENERAL]);
      const authorIdFromCustom = authorId || interaction.user.id;
      try {
        const miembroAutor = await interaction.guild.members.fetch(authorIdFromCustom);
        const rolesRemoved = [];

        // Quitar roles que tenga el autor (si puede)
        for (const roleId of rolesToRemove) {
          if (miembroAutor.roles.cache.has(roleId)) {
            try {
              await miembroAutor.roles.remove(roleId);
              rolesRemoved.push(roleId);
            } catch {
              // No poder quitar un rol no interrumpe el test
            }
          }
        }

        // Usar el mismo embed (plantilla) — se envía solo al autor en el test
        const targetChannelIdForTest = parts[3] || interaction.channel.id;
        const embedForAuthor = buildClosureEmbed(miembroAutor.id, interaction.user.id, targetChannelIdForTest);
        let dmOk = true;
        try {
          await miembroAutor.send({ embeds: [embedForAuthor] });
        } catch {
          dmOk = false;
        }

        // En el test: publicar el anuncio (embed) en el canal indicado.
        // El usuario pidió que el embed del canal no se envíe por DM sino que se publique
        // en el propio canal que indicó en el comando.
        let channelSent = false;
        try {
          let testTargetChannel = null;
          try {
            testTargetChannel = await client.channels.fetch(targetChannelIdForTest);
          } catch {
            testTargetChannel = interaction.channel;
          }
          const embedForChannel = buildClosureEmbed(null, interaction.user.id, targetChannelIdForTest);
          if (testTargetChannel && typeof testTargetChannel.send === 'function') {
            await testTargetChannel.send({ embeds: [embedForChannel] });
            channelSent = true;
          }
        } catch (err) {
          console.error('No se pudo enviar el anuncio (test) al canal indicado:', err);
        }

        // Volver a poner los roles que se quitaron
        for (const roleId of rolesRemoved) {
          try {
            await miembroAutor.roles.add(roleId);
          } catch {
            // ignorar
          }
        }

        const partesRoles = rolesRemoved.length ? rolesRemoved.map(r => `<@&${r}>`).join(", ") : "(no tenía roles de trabajador)";
        const resultado = dmOk ? `✅ Test completado. MD enviado correctamente.` : `⚠️ Test completado pero no fue posible enviar MD al autor (privados cerrados).`;

        // Deshabilitar botones del mensaje original (si existe) y notificar al autor
        try {
          const disabled = interaction.message.components.map(row => {
            for (const c of row.components) c.setDisabled(true);
            return row;
          });
          await interaction.update({ components: disabled }).catch(() => null);
        } catch {}

        if (!interaction.replied && !interaction.deferred) {
          try { await interaction.deferReply({ ephemeral: true }); } catch {};
        }

        const canalEstado = channelSent ? '✅ Anuncio (test) enviado al canal.' : '⚠️ No se pudo enviar el anuncio (test) al canal.';
        await interaction.followUp({ content: `${resultado}\nRoles afectados durante el test: ${partesRoles}\n${canalEstado}`, ephemeral: true });

        // Enviar log al canal de administración sobre el test
        try {
          const canalAdmin = await client.channels.fetch(CANAL_LOGS_ADMIN);
          const logEmbed = new EmbedBuilder()
            .setTitle("🛠️ Registro de Test - Cierre de negocio")
            .setDescription("Se ha ejecutado una prueba del cierre del negocio.")
            .addFields(
              { name: "Ejecutado por", value: `<@${interaction.user.id}>`, inline: true },
              { name: "Canal objetivo (test)", value: `<#${targetChannelIdForTest}>`, inline: true },
              { name: "MD al autor", value: dmOk ? "✅ Sí" : "❌ No", inline: true },
              { name: "Anuncio en canal (test)", value: channelSent ? "✅ Enviado" : "❌ Falló", inline: true },
              { name: "Roles afectados (autor)", value: partesRoles, inline: false }
            )
            .setColor(0xffa500)
            .setTimestamp();
          if (canalAdmin && typeof canalAdmin.send === 'function') await canalAdmin.send({ embeds: [logEmbed] }).catch(() => null);
        } catch (err) {
          console.error('No se pudo enviar log de test al canal admin:', err);
        }
      } catch (err) {
        console.error("Error en test de cerrarNegocio:", err);
        try { await interaction.update({ components: [] }).catch(() => null); } catch {}
        if (!interaction.replied && !interaction.deferred) {
          try { await interaction.deferReply({ ephemeral: true }); } catch {}
        }
        await interaction.followUp({ content: "❌ Ocurrió un error durante el test.", ephemeral: true });
      }
      return;
    }

    if (action === "cancel") {
      try {
        const disabled = interaction.message.components.map(row => {
          for (const c of row.components) c.setDisabled(true);
          return row;
        });
        await interaction.update({ components: disabled }).catch(() => null);
      } catch {}

      if (!interaction.replied && !interaction.deferred) {
        try { await interaction.deferReply({ ephemeral: true }); } catch {};
      }
      await interaction.followUp({ content: "❌ Cierre cancelado.", ephemeral: true });
      return;
    }

    if (action === "confirm") {
      try {
        await interaction.guild.members.fetch();
        const rolesToRemove = Object.values(ROLES_TRABAJADORES).concat([ROL_GENERAL]);
        const members = interaction.guild.members.cache;

        const enviados = [];
        const noEnviados = [];

        // Para poder anunciar en el canal indicado (viene en customId como parte 4)
        const targetChannelId = parts[3] || interaction.channel.id;
        let targetChannel = null;
        try {
          targetChannel = await client.channels.fetch(targetChannelId);
        } catch {
          targetChannel = interaction.channel;
        }

        // Enviar MD de despido a cada trabajador que tenga alguno de los roles, luego quitar roles
        for (const [, member] of members) {
          let hasRole = false;
          for (const roleId of rolesToRemove) {
            if (member.roles.cache.has(roleId)) {
              hasRole = true;
              break;
            }
          }
          if (!hasRole) continue;

          // Reutilizar la misma plantilla de embed (personalizada por destinatario)
          const embedForMember = buildClosureEmbed(member.id, interaction.user.id, targetChannelId);
          try {
            await member.send({ embeds: [embedForMember] });
            enviados.push(`<@${member.id}>`);
          } catch {
            noEnviados.push(`<@${member.id}>`);
          }

          // Quitar roles de trabajador al miembro
          for (const roleId of rolesToRemove) {
            if (member.roles.cache.has(roleId)) {
              await member.roles.remove(roleId).catch(() => null);
            }
          }
        }

        // Enviar anuncio al canal indicado
        // Usar la misma plantilla para el anuncio en canal (embed genérico sin destinatario)
        const embedForChannel = buildClosureEmbed(null, interaction.user.id, targetChannelId);
        try {
          if (targetChannel && typeof targetChannel.send === 'function') {
            await targetChannel.send({ embeds: [embedForChannel] });
          } else {
            await interaction.channel.send({ embeds: [embedForChannel] });
          }
        } catch (err) {
          console.error("No se pudo enviar el anuncio al canal indicado:", err);
          try { await interaction.channel.send({ embeds: [embedForChannel] }); } catch {}
        }

        // Preparar resumen para el autor
        const maxList = 30;
        const enviadosList = enviados.slice(0, maxList).join(", ") || "(ninguno)";
        const noEnviadosList = noEnviados.slice(0, maxList).join(", ") || "(ninguno)";

        try {
          const disabled = interaction.message.components.map(row => {
            for (const c of row.components) c.setDisabled(true);
            return row;
          });
          await interaction.update({ components: disabled }).catch(() => null);
        } catch {}

        if (!interaction.replied && !interaction.deferred) {
          try { await interaction.deferReply({ ephemeral: true }); } catch {};
        }

        await interaction.followUp({ content: `✅ Negocio cerrado. MD enviados a ${enviados.length} miembros. No se pudo enviar MD a ${noEnviados.length} miembros.\nEnviados: ${enviadosList}\nNo enviados: ${noEnviadosList}`, ephemeral: true });

        // Enviar log detallado al canal de administración
        try {
          const canalAdmin = await client.channels.fetch(CANAL_LOGS_ADMIN);
          const logEmbed = new EmbedBuilder()
            .setTitle("⚠️ Registro de Cierre - Tropical Heights")
            .setDescription(`Cierre ejecutado por <@${interaction.user.id}>.`)
            .addFields(
              { name: "MD enviados", value: `${enviados.length}`, inline: true },
              { name: "MD fallidos", value: `${noEnviados.length}`, inline: true },
              { name: "Canal anuncio", value: `<#${targetChannelId}>`, inline: true },
              { name: "Enviados (muestra)", value: enviadosList, inline: false },
              { name: "No enviados (muestra)", value: noEnviadosList, inline: false }
            )
            .setColor(0xFF0000)
            .setTimestamp();
          if (canalAdmin && typeof canalAdmin.send === 'function') await canalAdmin.send({ embeds: [logEmbed] }).catch(() => null);
        } catch (err) {
          console.error('No se pudo enviar log de cierre al canal admin:', err);
        }
      } catch (error) {
        console.error("Error cerrando negocio:", error);
        try { await interaction.update({ components: [] }).catch(() => null); } catch {}
        if (!interaction.replied && !interaction.deferred) {
          try { await interaction.deferReply({ ephemeral: true }); } catch {}
        }
        await interaction.followUp({ content: "❌ Ocurrió un error al cerrar el negocio.", ephemeral: true });
      }

      return;
    }
  }

  if (!interaction.isCommand()) return;

  // --- SANCIONAR ---
  if (interaction.commandName === "sancionar") {
    if (!interaction.member.roles.cache.has(PERMISO_ROL)) {
      await interaction.reply({ content: "❌ No tienes permiso para usar este comando.", ephemeral: true });
      return;
    }

    const usuario = interaction.options.getUser("usuario");
    const motivo = interaction.options.getString("motivo");
    const nivel = interaction.options.getString("nivel") || "No especificado";

    const sancionEmbed = new EmbedBuilder()
      .setTitle("🌴 Aviso disciplinario - Tropical Heights")
      .setDescription(
        `Hola <@${usuario.id}>, lamentamos informarte que has recibido una **sanción disciplinaria** dentro del equipo de **Tropical Heights**.  
Este tipo de medidas buscan mantener el buen ambiente, la profesionalidad y el espíritu positivo que nos caracteriza. 🍹`
      )
      .addFields(
        { name: "📋 Motivo", value: motivo },
        { name: "⚖️ Nivel de sanción", value: nivel },
        { name: "🧾 Emitida por", value: `<@${interaction.user.id}>` }
      )
      .setColor(0xffa500)
      .setThumbnail("https://cdn.discordapp.com/emojis/1094640745850847232.webp?size=96&quality=lossless")
      .setFooter({ text: "Tropical Heights • Recursos Humanos", iconURL: interaction.client.user.displayAvatarURL() })
      .setTimestamp();

    try {
      await usuario.send({ embeds: [sancionEmbed] });
      await interaction.reply({ content: `✅ ${usuario.tag} ha sido sancionado correctamente.`, ephemeral: true });
    } catch {
      await interaction.reply({ content: `⚠️ No se pudo enviar mensaje a ${usuario.tag} (posiblemente tenga los MD cerrados).`, ephemeral: true });
    }

    // Canal de logs
    const CANAL_LOGS_SANCIONES = "1433231478795272344";
    const canalLogs = await client.channels.fetch(CANAL_LOGS_SANCIONES);

    const logEmbed = new EmbedBuilder()
      .setTitle("📋 Nueva sanción - Tropical Heights")
      .setDescription("Se ha registrado una nueva sanción disciplinaria en el equipo. 🌴")
      .addFields(
        { name: "👤 Empleado", value: `<@${usuario.id}>`, inline: true },
        { name: "🧾 Emitida por", value: `<@${interaction.user.id}>`, inline: true },
        { name: "📋 Motivo", value: motivo },
        { name: "⚖️ Nivel de sanción", value: nivel }
      )
      .setColor(0xff4500)
      .setThumbnail("https://cdn.discordapp.com/emojis/1094640745850847232.webp?size=96&quality=lossless")
      .setFooter({ text: "Tropical Heights • Departamento de Personal", iconURL: interaction.client.user.displayAvatarURL() })
      .setTimestamp();

    await canalLogs.send({ embeds: [logEmbed] });
  }

  // --- PING ---
  if (interaction.commandName === "ping") {
    const inicio = Date.now();
    await interaction.reply({ content: "🏓 Ping..." });
    const tiempo = Date.now() - inicio;
    await interaction.editReply(`🏓 Pong! El bot ha tardado en responder: **${tiempo} ms**`);
  }

  // --- CERRAR ---
  if (interaction.commandName === "cerrarnegocio") {
    if (!interaction.member.roles.cache.has(PERMISO_ROL)) {
      await interaction.reply({ content: "❌ No tienes permiso para usar este comando.", ephemeral: true });
      return;
    }

    const canalOption = interaction.options.getChannel("canal");
    const canalId = canalOption ? canalOption.id : interaction.channel.id;

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`cerrarnegocio:confirm:${interaction.user.id}:${canalId}`).setLabel("Sí, cerrar").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`cerrarnegocio:cancel:${interaction.user.id}:${canalId}`).setLabel("No, cancelar").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`cerrarnegocio:test:${interaction.user.id}:${canalId}`).setLabel("Test").setStyle(ButtonStyle.Primary),
    );

    await interaction.reply({ content: "¿Confirmas que quieres cerrar el negocio y despedir a toda la plantilla?", components: [row], ephemeral: true });
    return;
  }

  // --- EMPLEO ---
  if (interaction.commandName === "empleo") {
    if (!interaction.member.roles.cache.has(PERMISO_ROL)) {
      await interaction.reply({ content: "❌ No tienes permiso para usar este comando.", ephemeral: true });
      return;
    }

    const accion = interaction.options.getString("accion");
    const cargo = interaction.options.getString("cargo");
    const usuario = interaction.options.getUser("usuario");

    const ROLES_TRABAJADORES = {
      encargado: "1420054071469150268",
      empleado: "1420054160539123814",
      practicas: "1420054280571981844",
      reserva: "1420839581229514822",
    };
    const ROL_GENERAL = "1404899066822791320";

    const miembroServidor = await interaction.guild.members.fetch(usuario.id);
    const rolesActuales = miembroServidor.roles.cache;
    const rolesAEliminar = Object.values(ROLES_TRABAJADORES).concat([ROL_GENERAL]);

    for (const rolId of rolesAEliminar) {
      if (rolesActuales.has(rolId)) await miembroServidor.roles.remove(rolId).catch(() => null);
    }

    if (accion === "despido") {
      // No se asigna ningún rol
    } else if (accion === "reserva") {
      await miembroServidor.roles.add(ROLES_TRABAJADORES.reserva).catch(() => null);
    } else {
      if (ROLES_TRABAJADORES[cargo]) await miembroServidor.roles.add(ROLES_TRABAJADORES[cargo]).catch(() => null);
      await miembroServidor.roles.add(ROL_GENERAL).catch(() => null);
    }

    let mensaje = "";
    switch (accion) {
      case "contrato":
        mensaje = `🎉 ¡Felicidades <@${usuario.id}>! Has sido **contratado** como **${cargo}** en Tropical Heights. 🚀`;
        break;
      case "ascenso":
        mensaje = `📈 ¡Enhorabuena <@${usuario.id}>! Has sido **ascendido** al cargo de **${cargo}**. 🏆`;
        break;
      case "descenso":
        mensaje = `⚖️ Hola <@${usuario.id}>, se ha decidido tu **descenso** al cargo de **${cargo}**.`;
        break;
      case "despido":
        mensaje = `📉 Lo sentimos <@${usuario.id}>, tu etapa en Tropical Heights llega a su fin. 🍹`;
        break;
      case "reserva":
        mensaje = `📦 <@${usuario.id}>, formas parte del equipo de reserva de Tropical Heights. 🌴`;
        break;
    }

    try {
      await usuario.send(mensaje);
      await interaction.reply({ content: `✅ Mensaje enviado correctamente a ${usuario.tag}.`, ephemeral: true });
    } catch {
      await interaction.reply({ content: `❌ No se pudo enviar mensaje a ${usuario.tag}.`, ephemeral: true });
    }
  }

  // --- FACTURA ---
  if (interaction.commandName === "factura") {
    const ROL_TRABAJADOR = "1404899066822791320";

    if (!interaction.member.roles.cache.has(ROL_TRABAJADOR)) {
      await interaction.reply({ content: "❌ No tienes permiso para usar este comando. Solo los trabajadores pueden emitir facturas.", ephemeral: true });
      return;
    }

    const codigo = interaction.options.getString("codigo");
    const cliente = interaction.options.getUser("cliente");
    const urlFactura = `https://gamingespyt.github.io/tropical/facturas/index.html?data=${codigo}`;

    // Embed para el trabajador que emite la factura
    const embedTrabajador = new EmbedBuilder()
      .setTitle("✅ Factura Emitida con Éxito")
      .setDescription(`🌴 Has emitido una factura para **${cliente.tag}** en **Tropical Heights**.\n\n¡Gracias por tu excelente trabajo! 🍹`)
      .addFields(
        { name: "👤 Cliente", value: `<@${cliente.id}>`, inline: true },
        { name: "📄 Factura", value: `[🔗 Ver documento](${urlFactura})`, inline: true }
      )
      .setColor(0x57F287)
      .setThumbnail("https://cdn.discordapp.com/emojis/1094640745850847232.webp?size=96&quality=lossless")
      .setFooter({ text: "Tropical Heights • Sistema de Facturación", iconURL: interaction.client.user.displayAvatarURL() })
      .setTimestamp();

    // Embed para el cliente
    const embedCliente = new EmbedBuilder()
      .setTitle("🧾 Nueva Factura - Tropical Heights")
      .setDescription(`Hola <@${cliente.id}>, 🌴\n\nHas recibido una nueva **factura** de **Tropical Heights**.\nPuedes consultarla haciendo clic en el enlace de abajo. 🍹✨`)
      .addFields(
        { name: "👔 Emitida por", value: `<@${interaction.user.id}>`, inline: true },
        { name: "📄 Tu factura", value: `[🔗 Ver documento](${urlFactura})`, inline: true }
      )
      .setColor(0xFEE75C)
      .setThumbnail("https://cdn.discordapp.com/emojis/1094640745850847232.webp?size=96&quality=lossless")
      .setFooter({ text: "Tropical Heights • Departamento de Facturación", iconURL: interaction.client.user.displayAvatarURL() })
      .setTimestamp();

    // Embed para logs
    const embedLogs = new EmbedBuilder()
      .setTitle("📊 Registro de Factura")
      .setDescription("🌴 Se ha registrado una nueva factura en el sistema de **Tropical Heights**.")
      .addFields(
        { name: "👔 Trabajador", value: `<@${interaction.user.id}>`, inline: true },
        { name: "👤 Cliente", value: `<@${cliente.id}>`, inline: true },
        { name: "📋 Código", value: `\`${codigo}\``, inline: false },
        { name: "🔗 Enlace", value: `[Ver factura completa](${urlFactura})`, inline: false }
      )
      .setColor(0x5865F2)
      .setThumbnail("https://cdn.discordapp.com/emojis/1094640745850847232.webp?size=96&quality=lossless")
      .setFooter({ text: "Tropical Heights • Sistema de Logs", iconURL: interaction.client.user.displayAvatarURL() })
      .setTimestamp();

    // Enviar factura al cliente primero
    try {
      await cliente.send({ embeds: [embedCliente] });
    } catch {
      await interaction.reply({ content: `❌ No se pudo enviar la factura a ${cliente.tag} (posiblemente tenga los MD cerrados). La factura no ha sido procesada.`, ephemeral: true });
      return;
    }

    // Si se envió correctamente al cliente, procesar el resto
    await interaction.reply({ content: `✅ Factura emitida correctamente. Se ha enviado a ${cliente.tag}.`, ephemeral: true });

    // Enviar mensaje al trabajador
    try {
      await interaction.user.send({ embeds: [embedTrabajador] });
    } catch {
      console.log("No se pudo enviar mensaje al trabajador (MD cerrados)");
    }

    // Enviar logs al canal
    const CANAL_LOGS_FACTURAS = "1440811297582092410";
    try {
      const canalLogs = await client.channels.fetch(CANAL_LOGS_FACTURAS);
      await canalLogs.send({ embeds: [embedLogs] });
    } catch (error) {
      console.error("Error al enviar logs de factura:", error);
    }
  }
});

// --- LOGIN ---
client.login(TOKEN);
