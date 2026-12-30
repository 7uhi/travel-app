import { isSupportedCurrency } from "@/lib/currencies";
import { parseUtcDate } from "@/lib/dates";
import { findExchangeRate } from "@/lib/exchange-rates";
import { reportError } from "@/lib/report-error";
import { currentUserId } from "@/lib/session";

/**
 * The rate the expense form converts with. A route rather than a server
 * action, because actions run one at a time and can't be cancelled.
 */
export async function GET(request: Request) {
  if (!(await currentUserId())) return Response.json({}, { status: 401 });

  const { searchParams } = new URL(request.url);
  const [from, to, date] = ["from", "to", "date"].map((name) => searchParams.get(name) ?? "");
  const day = parseUtcDate(date)?.toISOString().slice(0, 10);
  if (!isSupportedCurrency(from) || !isSupportedCurrency(to) || !day) {
    return Response.json({}, { status: 400 });
  }

  try {
    return Response.json(await findExchangeRate(from, to, day));
  } catch (error) {
    reportError("findExchangeRate", error);
    return Response.json({}, { status: 502 });
  }
}
