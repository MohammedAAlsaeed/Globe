<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreMapRequest;
use App\Http\Requests\UpdateMapRequest;
use App\Http\Resources\MapResource;
use App\Models\Map;
use App\Services\Entitlements;
use App\Services\MapDocuments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** The signed-in user's maps. */
class MapController extends Controller
{
    public function __construct(
        private MapDocuments $documents,
        private Entitlements $entitlements,
    ) {}

    /** Newest first, with how many more the plan allows. */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $maps = $user->maps()->latest('updated_at')->get();

        return response()->json([
            'data' => MapResource::collection($maps),
            'limits' => [
                'count' => $maps->count(),
                'max' => $this->entitlements->plan($user)->max_maps,
            ],
        ]);
    }

    public function store(StoreMapRequest $request): JsonResponse
    {
        $user = $request->user();
        $saveId = $request->validated('save_id');
        // The same upload sent again (its answer was lost): the map it made.
        if ($existing = $this->documents->createdBy($user, $saveId)) {
            return (new MapResource($existing))->response()->setStatusCode(201);
        }
        $this->entitlements->ensureCanCreateMap($user);

        $map = $this->documents->create(
            $user,
            $request->safe()->only(['name', 'width', 'height', 'schema_version']),
            $request->documentJson(),
            $saveId,
        );

        return (new MapResource($map))->response()->setStatusCode(201);
    }

    /** Metadata plus the document, streamed as stored (no decode/re-encode). */
    public function show(Map $map): Response
    {
        Gate::authorize('view', $map);
        $meta = json_encode(new MapResource($map), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        return response('{"data":'.$meta.',"document":'.$this->documents->read($map).'}', 200, [
            'Content-Type' => 'application/json',
        ]);
    }

    public function update(UpdateMapRequest $request, Map $map): MapResource
    {
        Gate::authorize('update', $map);
        // The revision check happens under the row lock (see MapDocuments).
        $map = $this->documents->update(
            $map,
            $request->documentJson(),
            $request->safe()->only(['name', 'width', 'height', 'schema_version']),
            (int) $request->validated('revision'),
            $request->validated('save_id'),
        );

        return new MapResource($map);
    }

    /** Renames a map without touching its document. */
    public function rename(Request $request, Map $map): MapResource
    {
        Gate::authorize('update', $map);
        $map->update($request->validate(['name' => ['required', 'string', 'max:120']]));

        return new MapResource($map);
    }

    /**
     * A new map with the same document and preview, on its own from then on.
     * Copied on the server: nothing is downloaded or uploaded again.
     */
    public function duplicate(Request $request, Map $map): JsonResponse
    {
        Gate::authorize('view', $map);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'save_id' => ['sometimes', 'string', 'max:40', 'regex:/^[A-Za-z0-9_-]+$/'],
        ]);
        $user = $request->user();
        $saveId = $data['save_id'] ?? null;
        // The same request sent again (its answer was lost): the copy it made.
        $copy = $this->documents->createdBy($user, $saveId);
        if (! $copy) {
            $this->entitlements->ensureCanCreateMap($user);
            $copy = $this->documents->duplicate($map, $user, $data['name'] ?? $map->name, $saveId);
        }

        return (new MapResource($copy))->response()->setStatusCode(201);
    }

    /** Moves a map to the trash (purged later; see maps:purge-trashed). */
    public function destroy(Map $map): Response
    {
        Gate::authorize('delete', $map);
        $map->delete();

        return response()->noContent();
    }
}
