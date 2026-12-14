import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("shop_id")
      .eq("id", user.id)
      .maybeSingle();

    let shopId = profile?.shop_id ?? null;
    if (!shopId) {
      const { data: ensuredShopId } = await supabase.rpc("ensure_shop_profile");
      shopId = ensuredShopId ?? null;
    }

    if (!shopId) {
      return NextResponse.json(
        { error: "Shop profile not found" },
        { status: 403 }
      );
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "Cloudinary environment variables are not configured" },
        { status: 500 }
      );
    }

    const timestamp = Math.round(Date.now() / 1000);
    const folder = `kuttu/${shopId}`;

    const signature = cloudinary.utils.api_sign_request(
      { timestamp, folder },
      apiSecret
    );

    return NextResponse.json({
      timestamp,
      folder,
      signature,
      apiKey,
      cloudName,
    });
  } catch (err) {
    console.error("sign-upload error:", err);
    return NextResponse.json(
      { error: "Failed to generate upload signature" },
      { status: 500 }
    );
  }
}
