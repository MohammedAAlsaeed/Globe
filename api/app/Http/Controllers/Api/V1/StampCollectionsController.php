<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * A person's stamp collections: named lists of stamp sets from any pack,
 * kept with their account so every device has them. The editor also keeps a
 * copy on the device; `updated_at` (ms) says which copy is newer.
 * The editor's side is app/features/mapmaker/stamps/shelf.ts.
 */
class StampCollectionsController extends Controller
{
    public const MAX = 40;

    public const MAX_SETS = 500;

    public function show(Request $request): JsonResponse
    {
        return response()->json(['data' => self::present($request->user()->stamp_collections)]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'items' => ['present', 'array', 'max:'.self::MAX],
            'items.*' => ['array'],
            'items.*.id' => ['required', 'string', 'max:40', 'regex:/^[\w-]+$/', 'distinct'],
            'items.*.name' => ['required', 'string', 'max:60'],
            'items.*.sets' => ['present', 'array', 'max:'.self::MAX_SETS],
            // As in StampFavoritesController: "mountain", "s:<pack>:<set>"…
            'items.*.sets.*' => ['string', 'max:120', 'regex:/^[\w:.-]+$/'],
            'updated_at' => ['required', 'integer', 'min:0'],
        ]);
        $collections = [
            'items' => array_map(fn (array $item) => [
                'id' => $item['id'],
                'name' => $item['name'],
                'sets' => array_values(array_unique($item['sets'])),
            ], array_values($data['items'])),
            'updated_at' => (int) $data['updated_at'],
        ];
        $request->user()->forceFill(['stamp_collections' => $collections])->save();

        return response()->json(['data' => self::present($collections)]);
    }

    private static function present(?array $collections): array
    {
        return [
            'items' => $collections['items'] ?? [],
            'updated_at' => $collections['updated_at'] ?? 0,
        ];
    }
}
