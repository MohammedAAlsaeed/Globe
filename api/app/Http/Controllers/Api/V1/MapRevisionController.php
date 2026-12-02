<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Map;
use App\Models\MapVersion;
use App\Services\MapDocuments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/**
 * A map's revision history: the current revision and the earlier ones kept
 * (see MapDocuments::prune). Read-only: the editor restores a revision by
 * opening it and saving it as a new revision, through the usual save (with
 * its revision check), so restoring never overwrites anything.
 */
class MapRevisionController extends Controller
{
    public function __construct(private MapDocuments $documents) {}

    public function index(Map $map): JsonResponse
    {
        Gate::authorize('view', $map);

        return response()->json(['data' => $this->documents->revisions($map)]);
    }

    /** One revision's document, streamed as stored (like MapController::show). */
    public function show(Map $map, int $revision): Response
    {
        Gate::authorize('view', $map);
        if ($revision === $map->revision) {
            $json = $this->documents->read($map);
        } else {
            /** @var MapVersion $version */
            $version = $map->versions()->where('revision', $revision)->firstOrFail();
            $json = $this->documents->readVersion($map, $version);
        }

        return response('{"data":{"revision":'.$revision.'},"document":'.$json.'}', 200, [
            'Content-Type' => 'application/json',
        ]);
    }
}
