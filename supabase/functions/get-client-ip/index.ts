import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // 處理 CORS 預檢請求
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // 從 Header 中獲取 IP
  // x-forwarded-for 通常包含真實客戶端 IP
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0] || 
                   req.headers.get("cf-connecting-ip") || 
                   "unknown";

  return new Response(
    JSON.stringify({ ip: clientIp }),
    { 
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200 
    },
  )
})
