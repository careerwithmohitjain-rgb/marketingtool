import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { APP_CONFIG } from "@/lib/config";

/**
 * Serves a self-contained embeddable JavaScript widget that mounts the opt-in form
 * into any external website via `<script src=".../api/opt-in-forms/widget/SLUG"></script>`.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const form = await prisma.optInForm.findUnique({
    where: { slug },
    select: { slug: true, active: true },
  });

  if (!form || !form.active) {
    return new NextResponse("console.warn('Marketing Hub widget not found');", {
      status: 404,
      headers: { "Content-Type": "application/javascript; charset=utf-8" },
    });
  }

  const formUrl = `${APP_CONFIG.appUrl}/forms/${encodeURIComponent(form.slug)}`;
  const script = `(function(){
  var target = document.currentScript;
  var iframe = document.createElement('iframe');
  iframe.src = ${JSON.stringify(formUrl)};
  iframe.style.width = '100%';
  iframe.style.maxWidth = '460px';
  iframe.style.height = '540px';
  iframe.style.border = '0';
  iframe.style.borderRadius = '12px';
  iframe.title = 'Marketing Opt-In Form';
  if (target && target.parentNode) {
    target.parentNode.insertBefore(iframe, target.nextSibling);
  } else {
    document.body.appendChild(iframe);
  }
})();`;

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
