<?php

namespace Tests\Feature;

use App\Models\Media;
use App\Services\MediaFiles;
use App\Services\Storage;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class MediaTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['fermeditech.storage_dir' => storage_path('framework/testing/files')]);
    }

    private function jpeg(int $w, int $h): string
    {
        $img = imagecreatetruecolor($w, $h);
        imagefill($img, 0, 0, imagecolorallocate($img, 30, 115, 149));
        ob_start();
        imagejpeg($img);

        return ob_get_clean();
    }

    public function test_upload_makes_webp_and_avif_variants_below_the_original_width(): void
    {
        $this->signIn($this->makeUser());
        $file = UploadedFile::fake()->createWithContent('photo.jpg', $this->jpeg(1200, 800));
        $r = $this->withCredentials()->withUnencryptedCookies($this->sessionCookies)
            ->post('/api/admin/media', ['file' => $file, 'visibility' => 'PUBLIC'], ['Origin' => config('fermeditech.web_origin'), 'X-CSRF-Token' => $this->csrf, 'Accept' => 'application/json']);
        $r->assertCreated();
        $this->assertSame('image/jpeg', $r->json('mimeType'));
        $this->assertSame(['480', 'avif-480', '960', 'avif-960'], array_map('strval', array_keys($r->json('variants'))));
        $m = Media::find($r->json('id'));
        foreach ((array) $m->variants as $key) {
            $this->assertTrue(Storage::exists('PUBLIC', $key), "{$key} stored");
        }
        $this->assertStringStartsWith('/media/', $r->json('url'));
    }

    public function test_refuses_files_that_are_not_images_or_pdf(): void
    {
        $this->expectExceptionMessage('Only JPEG, PNG, WebP, AVIF, GIF images and PDF documents are allowed');
        MediaFiles::store('<?php echo 1;', 'x.jpg', 'PUBLIC', null);
    }

    public function test_small_images_get_one_variant_at_their_own_width(): void
    {
        $this->assertSame([300], MediaFiles::variantWidths(300));
        $this->assertSame([480, 960, 1600], MediaFiles::variantWidths(4000));
    }
}
