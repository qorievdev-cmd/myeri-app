import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !serviceRoleKey) {
    return reply(401, { error: "Unauthorized" });
  }

  const db = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const jwt = authorization.slice("Bearer ".length);
  const { data: authData, error: authError } = await db.auth.getUser(jwt);
  if (authError || !authData.user) return reply(401, { error: "Invalid session" });
  const actorId = authData.user.id;

  let body: { event?: string; bookingId?: number; messageId?: number; supportMessageId?: number };
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: "Invalid request body" });
  }

  let title = "Новое уведомление";
  let message = "Откройте приложение Ёри-и Ман.";
  let data: Record<string, unknown> = {};
  let recipientIds: string[] = [];

  if (body.event === "booking_created" || body.event === "booking_updated") {
    if (!body.bookingId) return reply(400, { error: "bookingId is required" });
    const { data: booking, error } = await db.from("service_bookings").select("*").eq("id", body.bookingId).maybeSingle();
    if (error || !booking) return reply(404, { error: "Booking not found" });
    if (body.event === "booking_created") {
      if (booking.client_user_id !== actorId) return reply(403, { error: "Not the booking owner" });
      recipientIds = [booking.master_user_id];
      title = "Новая заявка на запись";
      message = `${booking.requested_date} в ${String(booking.requested_time).slice(0, 5)}`;
    } else {
      if (booking.client_user_id !== actorId && booking.master_user_id !== actorId) return reply(403, { error: "Not a booking participant" });
      recipientIds = [booking.client_user_id === actorId ? booking.master_user_id : booking.client_user_id];
      title = booking.status === "accepted" ? "Запись подтверждена" : booking.status === "rejected" ? "Запись отклонена" : booking.status === "completed" ? "Услуга завершена" : "Запись отменена";
      message = `${booking.requested_date} в ${String(booking.requested_time).slice(0, 5)}`;
    }
    data = { type: "booking", bookingId: booking.id };
  } else if (body.event === "message_created") {
    if (!body.messageId) return reply(400, { error: "messageId is required" });
    const { data: chatMessage, error } = await db.from("messages").select("id, master_id, sender_user_id, recipient_user_id, message_type, message").eq("id", body.messageId).maybeSingle();
    if (error || !chatMessage) return reply(404, { error: "Message not found" });
    if (chatMessage.sender_user_id !== actorId) return reply(403, { error: "Not the message sender" });
    const { data: listing } = await db.from("masters").select("owner_user_id").eq("id", chatMessage.master_id).maybeSingle();
    if (!listing?.owner_user_id) return reply(200, { sent: false, reason: "No listing owner" });
    const target = actorId === listing.owner_user_id ? chatMessage.recipient_user_id : listing.owner_user_id;
    if (!target || target === actorId) return reply(200, { sent: false, reason: "No message recipient" });
    recipientIds = [target];
    title = "Новое сообщение";
    message = chatMessage.message_type === "text" ? String(chatMessage.message || "Новое сообщение").slice(0, 160) : chatMessage.message_type === "image" ? "Новое фото" : "Новое голосовое сообщение";
    data = { type: "message", messageId: chatMessage.id, masterId: chatMessage.master_id };
  } else if (body.event === "support_message") {
    if (!body.supportMessageId) return reply(400, { error: "supportMessageId is required" });
    const { data: supportMessage, error } = await db.from("support_messages").select("id, user_id, sender_user_id, body").eq("id", body.supportMessageId).maybeSingle();
    if (error || !supportMessage) return reply(404, { error: "Support message not found" });
    if (supportMessage.sender_user_id !== actorId) return reply(403, { error: "Not the message sender" });
    if (actorId === supportMessage.user_id) {
      const { data: admins } = await db.from("user_profiles").select("id").eq("role", "admin");
      recipientIds = (admins || []).map((item) => item.id).filter((id) => id !== actorId);
      title = "Новое обращение в техподдержку";
    } else {
      recipientIds = [supportMessage.user_id];
      title = "Ответ техподдержки";
    }
    message = String(supportMessage.body).slice(0, 160);
    data = { type: "support", supportUserId: supportMessage.user_id };
  } else {
    return reply(400, { error: "Unsupported notification event" });
  }

  const uniqueRecipients = [...new Set(recipientIds)].filter((id) => id !== actorId);
  if (uniqueRecipients.length === 0) return reply(200, { sent: false, reason: "No recipient" });
  const { data: profiles, error: profileError } = await db.from("user_profiles").select("id, push_token").in("id", uniqueRecipients);
  if (profileError) return reply(500, { error: profileError.message });
  const pushes = (profiles || []).filter((profile) => typeof profile.push_token === "string" && profile.push_token.startsWith("ExponentPushToken[")).map((profile) => ({
    to: profile.push_token,
    sound: "default",
    priority: "high",
    title,
    body: message,
    data,
  }));
  if (pushes.length === 0) return reply(200, { sent: false, reason: "Recipient has no registered push token" });

  const expoResponse = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(pushes),
  });
  const expoResult = await expoResponse.json().catch(() => ({}));
  if (!expoResponse.ok) return reply(502, { error: "Expo Push API rejected the notification", details: expoResult });
  return reply(200, { sent: true, result: expoResult });
});
